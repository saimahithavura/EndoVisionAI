#!/usr/bin/env node
/**
 * Stack-Agnostic Dependency & CVE Normalizer (Phase 5)
 * Ingests npm audit JSON (backend & web), Python OSV / pip-audit JSON, and Trivy JSON outputs,
 * deduplicates overlapping advisories by package/target, classifies Application vs Build vs QA Tooling scope,
 * and emits normalized counts without suppressing genuine vulnerabilities.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function parseArgs(argv) {
  const args = {
    root: process.cwd(),
    npmAudit: null,
    webNpmAudit: null,
    pythonOsv: null,
    pipAudit: null,
    trivyJson: null,
    out: null
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) args.root = path.resolve(argv[++i]);
    else if (argv[i] === '--npm-audit' && argv[i + 1]) args.npmAudit = path.resolve(argv[++i]);
    else if (argv[i] === '--web-npm-audit' && argv[i + 1]) args.webNpmAudit = path.resolve(argv[++i]);
    else if (argv[i] === '--python-osv' && argv[i + 1]) args.pythonOsv = path.resolve(argv[++i]);
    else if (argv[i] === '--pip-audit' && argv[i + 1]) args.pipAudit = path.resolve(argv[++i]);
    else if (argv[i] === '--trivy-json' && argv[i + 1]) args.trivyJson = path.resolve(argv[++i]);
    else if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
  }
  return args;
}

function mapSeverity(sev) {
  const s = String(sev || 'moderate').toLowerCase();
  if (s === 'critical') return 'Critical';
  if (s === 'high') return 'High';
  if (s === 'medium' || s === 'moderate') return 'Medium';
  return 'Low';
}

function readJsonClean(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  const raw = (buf[0] === 0xff && buf[1] === 0xfe) ? buf.slice(2).toString('utf16le') : buf.toString('utf8');
  const firstBrace = raw.indexOf('{');
  const firstBracket = raw.indexOf('[');
  const start = firstBrace >= 0 && (firstBracket < 0 || firstBrace < firstBracket) ? firstBrace : firstBracket;
  if (start < 0) return null;
  return JSON.parse(raw.slice(start));
}

function findLockMeta(lockJson, pkgName) {
  if (!lockJson || !lockJson.packages) return null;
  const direct = lockJson.packages[`node_modules/${pkgName}`];
  if (direct) return direct;
  for (const [k, v] of Object.entries(lockJson.packages)) {
    if (k.endsWith(`/node_modules/${pkgName}`)) return v;
  }
  return null;
}

function classifyScope(targetOrEco, pkgName, backendLock, webLock) {
  const norm = String(targetOrEco || '').replace(/\\/g, '/').toLowerCase();
  if (
    norm.includes('selenium-tests/') ||
    norm.includes('appium-tests/') ||
    norm.includes('load-tests/') ||
    norm.includes('scripts/security/')
  ) {
    return { label: 'QA / Test Harness (Non-Application)', isAppScope: false };
  }
  if (norm.includes('web/')) {
    const meta = findLockMeta(webLock, pkgName);
    if (meta && meta.dev) {
      return { label: 'Build / Dev Dependency (Web)', isAppScope: true };
    }
    return { label: 'Production Application (Web)', isAppScope: true };
  }
  if (norm.includes('backend/ml/') || norm.includes('pypi') || norm.includes('requirements')) {
    return { label: 'Production Application (Python ML)', isAppScope: true };
  }
  if (norm.includes('backend/')) {
    const meta = findLockMeta(backendLock, pkgName);
    if (meta && (meta.dev || meta.devOptional)) {
      return { label: 'Build / Dev Dependency (Backend)', isAppScope: true };
    }
    return { label: 'Production Application (Backend)', isAppScope: true };
  }
  return { label: 'Build / Dev Dependency', isAppScope: true };
}

function canonicalBucket(targetOrEco) {
  const norm = String(targetOrEco || '').replace(/\\/g, '/').toLowerCase();
  if (norm.includes('backend/package-lock.json')) return 'backend/package-lock.json';
  if (norm.includes('web/package-lock.json')) return 'web/package-lock.json';
  if (norm.includes('selenium-tests/package-lock.json')) return 'selenium-tests/package-lock.json';
  if (norm.includes('appium-tests/package-lock.json')) return 'appium-tests/package-lock.json';
  if (norm.includes('scripts/security/package-lock.json')) return 'scripts/security/package-lock.json';
  if (norm.includes('load-tests/package-lock.json')) return 'load-tests/package-lock.json';
  if (norm.includes('pypi') || norm.includes('requirements')) return 'pypi/backend-ml';
  return norm || 'unknown';
}

function normalizeNpmAudit(auditJson, lockJson, targetRel = 'backend/package-lock.json', backendLock = null, webLock = null) {
  const items = [];
  if (!auditJson || !auditJson.vulnerabilities) return items;

  for (const [name, v] of Object.entries(auditJson.vulnerabilities)) {
    const nodeMeta = findLockMeta(lockJson, name);
    const installedVersion = (nodeMeta && nodeMeta.version) || 'Transitive';
    const viaObjs = (v.via || []).filter((x) => typeof x === 'object');
    const viaStrings = (v.via || []).filter((x) => typeof x === 'string');

    const ids = Array.from(new Set(viaObjs.map((x) => {
      const m = String(x.url || '').match(/(GHSA-[a-z0-9-]+|CVE-[0-9-]+)$/i);
      return m ? m[1] : String(x.source || '');
    }).filter(Boolean)));

    const titles = viaObjs.map((x) => x.title).filter(Boolean);
    const cwes = Array.from(new Set(viaObjs.flatMap((x) => x.cwe || [])));
    const maxCvss = viaObjs.reduce((mx, x) => Math.max(mx, x.cvss && x.cvss.score ? Number(x.cvss.score) : 0), 0);

    let fixText = 'Manual upgrade / override';
    if (v.fixAvailable === true) fixText = 'Run npm audit fix';
    else if (v.fixAvailable && typeof v.fixAvailable === 'object') {
      fixText = `Upgrade ${v.fixAvailable.name} to ${v.fixAvailable.version}${v.fixAvailable.isSemVerMajor ? ' (breaking/major)' : ''}`;
    }

    const scopeInfo = classifyScope(targetRel, name, backendLock, webLock);
    items.push({
      bucket: canonicalBucket(targetRel),
      isAppScope: scopeInfo.isAppScope,
      ecosystem: `npm (${targetRel})`,
      packageName: name,
      installedVersion,
      dependencyScope: `${scopeInfo.label}${v.isDirect ? ' [Direct]' : ' [Transitive]'}`,
      severity: mapSeverity(v.severity),
      advisoryIdList: ids,
      advisoryIds: ids.length ? ids.join(', ') : `Via: ${viaStrings.join(', ')}`,
      cwe: cwes.join(', ') || 'See transitive advisory',
      cvss: maxCvss > 0 ? maxCvss.toFixed(1) : 'Unscored / N/A',
      vulnerableRange: v.range || 'N/A',
      summary: titles.length
        ? titles[0] + (titles.length > 1 ? ` (+${titles.length - 1} related advisories)` : '')
        : `Transitive risk via ${viaStrings.join(', ')}${v.effects && v.effects.length ? ` (affects ${v.effects.join(', ')})` : ''}`,
      fixAvailable: fixText
    });
  }
  return items;
}

function normalizePythonOsv(osvJson) {
  const items = [];
  if (!osvJson || !Array.isArray(osvJson.vulnerable)) return items;

  const order = { CRITICAL: 4, HIGH: 3, MODERATE: 2, MEDIUM: 2, LOW: 1 };
  for (const pkg of osvJson.vulnerable) {
    let highestSev = 'MODERATE';
    for (const d of pkg.details || []) {
      const s = String(d.severity || '').toUpperCase();
      if ((order[s] || 0) > (order[highestSev] || 0)) highestSev = s;
    }
    const cveOrGhsa = Array.from(new Set(
      (pkg.details || []).flatMap((d) => [
        ...(d.aliases || []).filter((a) => a.startsWith('CVE-') || a.startsWith('GHSA-')),
        d.id
      ])
    ));
    const topDetail = (pkg.details || []).find((d) => String(d.severity || '').toUpperCase() === highestSev) || (pkg.details || [])[0];
    items.push({
      bucket: 'pypi/backend-ml',
      isAppScope: true,
      ecosystem: 'PyPI (backend/ml/venv)',
      packageName: pkg.package,
      installedVersion: pkg.version,
      dependencyScope: ['torch', 'pillow', 'scikit-learn', 'opencv-python', 'opencv-python-headless', 'numpy', 'pandas', 'xgboost', 'torchvision'].includes(pkg.package)
        ? 'Production Application (Python ML)'
        : 'Build / Env Tooling (Python)',
      severity: mapSeverity(highestSev),
      advisoryIdList: cveOrGhsa,
      advisoryIds: cveOrGhsa.join(', '),
      cwe: pkg.package === 'torch' ? 'CWE-502 (RCE in torch.load)' : 'See OSV Advisories',
      cvss: 'OSV Rated',
      vulnerableRange: `Installed ${pkg.version}`,
      summary: topDetail ? topDetail.summary : `${pkg.vulnCount} OSV advisories`,
      fixAvailable: pkg.package === 'torch'
        ? 'Upgrade torch to >= 2.15.0 and enforce weights_only=True'
        : `Upgrade ${pkg.package} to latest patched release`
    });
  }
  return items;
}

function normalizePipAudit(pipAuditJson) {
  const items = [];
  let scannedCount = 0;
  if (!pipAuditJson) return { items, scannedCount };

  const deps = Array.isArray(pipAuditJson)
    ? pipAuditJson
    : Array.isArray(pipAuditJson.dependencies)
      ? pipAuditJson.dependencies
      : [];
  scannedCount = deps.length;

  for (const pkg of deps) {
    if (!pkg || !Array.isArray(pkg.vulns) || pkg.vulns.length === 0) continue;
    const ids = Array.from(new Set(
      pkg.vulns.flatMap((v) => [v.id, ...(v.aliases || [])]).filter(Boolean)
    ));
    const fixVersions = Array.from(new Set(
      pkg.vulns.flatMap((v) => v.fix_versions || []).filter(Boolean)
    ));
    const firstDesc = (pkg.vulns[0] && pkg.vulns[0].description) || `${pkg.vulns.length} PyPI advisories`;
    items.push({
      bucket: 'pypi/backend-ml',
      isAppScope: true,
      ecosystem: 'PyPI (backend/ml/requirements.txt)',
      packageName: pkg.name,
      installedVersion: pkg.version || 'Unknown',
      dependencyScope: 'Production Application (Python ML)',
      severity: 'High',
      advisoryIdList: ids,
      advisoryIds: ids.join(', '),
      cwe: 'See PyPI / OSV Advisories',
      cvss: 'PyPI Advisory',
      vulnerableRange: pkg.version || 'N/A',
      summary: String(firstDesc).slice(0, 220),
      fixAvailable: fixVersions.length ? `Upgrade to ${fixVersions.join(', ')}` : 'See PyPI advisory'
    });
  }
  return { items, scannedCount };
}

function normalizeTrivy(trivyJson, backendLock, webLock) {
  const items = [];
  const trivyPythonPkgs = new Set();
  if (!trivyJson || !Array.isArray(trivyJson.Results)) {
    return { items, trivyPythonScannedCount: 0 };
  }
  for (const result of trivyJson.Results) {
    const target = result.Target || result.Type || 'Trivy FS';
    const isPip = /pip/i.test(result.Type || '') || /requirements/i.test(target);
    if (isPip) {
      for (const p of result.Packages || []) {
        if (p && p.Name) trivyPythonPkgs.add(`${p.Name}@${p.Version || ''}`);
      }
      for (const v of result.Vulnerabilities || []) {
        if (v && v.PkgName) trivyPythonPkgs.add(`${v.PkgName}@${v.InstalledVersion || ''}`);
      }
    }
    for (const vuln of result.Vulnerabilities || []) {
      const scopeInfo = classifyScope(target, vuln.PkgName, backendLock, webLock);
      const cvssScore = vuln.CVSS ? Object.values(vuln.CVSS).find((c) => c && c.V3Score)?.V3Score : null;
      items.push({
        bucket: canonicalBucket(target),
        isAppScope: scopeInfo.isAppScope,
        ecosystem: `${result.Type || 'Trivy FS'} (${target})`,
        packageName: vuln.PkgName,
        installedVersion: vuln.InstalledVersion || 'Unknown',
        dependencyScope: scopeInfo.label,
        severity: mapSeverity(vuln.Severity),
        advisoryIdList: vuln.VulnerabilityID ? [vuln.VulnerabilityID] : [],
        advisoryIds: vuln.VulnerabilityID || 'N/A',
        cwe: (vuln.CweIDs || []).join(', ') || 'N/A',
        cvss: cvssScore !== null && cvssScore !== undefined ? String(cvssScore) : 'N/A',
        vulnerableRange: vuln.InstalledVersion || 'N/A',
        summary: vuln.Title || vuln.Description || vuln.VulnerabilityID,
        fixAvailable: vuln.FixedVersion ? `Upgrade to ${vuln.FixedVersion}` : 'No upstream fix reported'
      });
    }
  }
  return { items, trivyPythonScannedCount: trivyPythonPkgs.size };
}

function deduplicateItems(rawItems) {
  const sevRank = { Critical: 4, High: 3, Medium: 2, Low: 1 };
  const merged = new Map();

  for (const item of rawItems) {
    const key = `${item.bucket}::${String(item.packageName).toLowerCase()}::${item.installedVersion}`;
    const ids = Array.isArray(item.advisoryIdList) && item.advisoryIdList.length > 0
      ? item.advisoryIdList
      : String(item.advisoryIds || '').split(',').map((s) => s.trim()).filter(Boolean);

    if (!merged.has(key)) {
      merged.set(key, {
        ...item,
        _idSet: new Set(ids),
        _cweSet: new Set(String(item.cwe || '').split(',').map((s) => s.trim()).filter((s) => s && s !== 'N/A' && s !== 'See transitive advisory'))
      });
      continue;
    }

    const ex = merged.get(key);
    for (const id of ids) ex._idSet.add(id);
    for (const c of String(item.cwe || '').split(',').map((s) => s.trim()).filter((s) => s && s !== 'N/A' && s !== 'See transitive advisory')) {
      ex._cweSet.add(c);
    }

    if ((sevRank[item.severity] || 0) > (sevRank[ex.severity] || 0)) {
      ex.severity = item.severity;
    }
    const curCvss = Number(ex.cvss);
    const newCvss = Number(item.cvss);
    if (!Number.isNaN(newCvss) && (Number.isNaN(curCvss) || newCvss > curCvss)) {
      ex.cvss = item.cvss;
    }
    if ((ex.fixAvailable === 'No upstream fix reported' || ex.fixAvailable === 'Manual upgrade / override') && item.fixAvailable && !item.fixAvailable.startsWith('No upstream')) {
      ex.fixAvailable = item.fixAvailable;
    }
    if (item.ecosystem.startsWith('npm (') && !ex.ecosystem.startsWith('npm (')) {
      ex.ecosystem = item.ecosystem;
    }
    ex.isAppScope = ex.isAppScope || item.isAppScope;
  }

  return Array.from(merged.values()).map((entry) => {
    const allIds = Array.from(entry._idSet);
    const idSummary = allIds.length > 6
      ? `${allIds.slice(0, 6).join(', ')} (+${allIds.length - 6} more)`
      : (allIds.join(', ') || entry.advisoryIds || 'N/A');
    const allCwes = Array.from(entry._cweSet);
    return {
      ecosystem: entry.ecosystem,
      packageName: entry.packageName,
      installedVersion: entry.installedVersion,
      dependencyScope: entry.dependencyScope,
      isAppScope: entry.isAppScope,
      severity: entry.severity,
      advisoryIds: idSummary,
      cwe: allCwes.join(', ') || entry.cwe || 'N/A',
      cvss: entry.cvss,
      vulnerableRange: entry.vulnerableRange,
      summary: entry.summary,
      fixAvailable: entry.fixAvailable
    };
  });
}

function summarizeList(list) {
  return {
    total: list.length,
    critical: list.filter((i) => i.severity === 'Critical').length,
    high: list.filter((i) => i.severity === 'High').length,
    medium: list.filter((i) => i.severity === 'Medium').length,
    low: list.filter((i) => i.severity === 'Low').length
  };
}

function main() {
  const args = parseArgs(process.argv);
  const backendDir = path.join(args.root, 'backend');
  const webDir = path.join(args.root, 'web');

  let npmAuditJson = readJsonClean(args.npmAudit);
  const backendLock = readJsonClean(path.join(backendDir, 'package-lock.json'));
  const webNpmAuditJson = readJsonClean(args.webNpmAudit);
  const webLock = readJsonClean(path.join(webDir, 'package-lock.json'));

  if (!npmAuditJson && fs.existsSync(path.join(backendDir, 'package-lock.json'))) {
    try {
      const out = execSync('npm audit --json', { cwd: backendDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      npmAuditJson = JSON.parse(out);
    } catch (err) {
      if (err.stdout) {
        try { npmAuditJson = JSON.parse(err.stdout); } catch { }
      }
    }
  }

  const pyOsvJson = readJsonClean(args.pythonOsv);
  const pipAuditJson = readJsonClean(args.pipAudit);
  const trivyJson = readJsonClean(args.trivyJson);

  const pipAuditNorm = normalizePipAudit(pipAuditJson);
  const trivyNorm = normalizeTrivy(trivyJson, backendLock, webLock);

  const rawItems = [
    ...normalizeNpmAudit(npmAuditJson, backendLock, 'backend/package-lock.json', backendLock, webLock),
    ...normalizeNpmAudit(webNpmAuditJson, webLock, 'web/package-lock.json', backendLock, webLock),
    ...normalizePythonOsv(pyOsvJson),
    ...pipAuditNorm.items,
    ...trivyNorm.items
  ];

  const items = deduplicateItems(rawItems);
  const sevOrder = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  items.sort((a, b) =>
    Number(b.isAppScope) - Number(a.isAppScope) ||
    (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9) ||
    a.packageName.localeCompare(b.packageName)
  );

  const numbered = items.map((item, idx) => ({
    id: `DEP-${String(idx + 1).padStart(2, '0')}`,
    ...item
  }));

  const appItems = numbered.filter((i) => i.isAppScope !== false);
  const toolingItems = numbered.filter((i) => i.isAppScope === false);

  const summary = {
    ...summarizeList(numbered),
    appCounts: summarizeList(appItems),
    toolingCounts: summarizeList(toolingItems),
    rawFindingCountBeforeDedup: rawItems.length,
    npmRawMetadata: npmAuditJson ? npmAuditJson.metadata : null,
    pythonScannedCount: pipAuditNorm.scannedCount || (pyOsvJson ? pyOsvJson.scanned : 0) || trivyNorm.trivyPythonScannedCount
  };

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify({ generatedAt: new Date().toISOString(), summary, dependencies: numbered }, null, 2));
  }
  console.log(JSON.stringify(summary));
}

if (require.main === module) main();
module.exports = { normalizeNpmAudit, normalizePythonOsv, normalizePipAudit, normalizeTrivy, deduplicateItems };
