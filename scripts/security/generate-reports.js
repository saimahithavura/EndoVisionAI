#!/usr/bin/env node
/**
 * Security Assessment Report & Excel Workbook Generator (Phase 6, 7 & 8)
 * Produces student-project-friendly and DevSecOps-ready deliverables inside
 * "Vulnerability Test Results/":
 *   - security-review.md
 *   - executive-summary.md
 *   - dependency-report.md
 *   - endpoint-inventory.xlsx (4 sheets: Security Findings, Endpoint Inventory, Dependency Vulnerabilities, Risk Summary)
 *   - findings.xlsx           (4 sheets: Security Findings, Endpoint Inventory, Dependency Vulnerabilities, Risk Summary)
 */

const fs = require('fs');
const path = require('path');

function loadExcelJS(rootDir) {
  const candidates = [
    path.join(__dirname, 'node_modules', 'exceljs'),
    path.join(rootDir, 'appium-tests', 'node_modules', 'exceljs'),
    path.join(rootDir, 'selenium-tests', 'node_modules', 'exceljs'),
    'exceljs'
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch { }
  }
  throw new Error('ExcelJS is not installed. Run "npm install" inside scripts/security/.');
}

function parseArgs(argv) {
  const args = {
    root: process.cwd(),
    discovery: null,
    sast: null,
    dast: null,
    deps: null,
    outDir: null,
    summaryOut: null,
    failOnCritical: false,
    toolsStatus: null
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) args.root = path.resolve(argv[++i]);
    else if (argv[i] === '--discovery' && argv[i + 1]) args.discovery = path.resolve(argv[++i]);
    else if (argv[i] === '--sast' && argv[i + 1]) args.sast = path.resolve(argv[++i]);
    else if (argv[i] === '--dast' && argv[i + 1]) args.dast = path.resolve(argv[++i]);
    else if (argv[i] === '--deps' && argv[i + 1]) args.deps = path.resolve(argv[++i]);
    else if (argv[i] === '--out-dir' && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
    else if (argv[i] === '--summary-out' && argv[i + 1]) args.summaryOut = path.resolve(argv[++i]);
    else if (argv[i] === '--tools-status' && argv[i + 1]) args.toolsStatus = path.resolve(argv[++i]);
    else if (argv[i] === '--fail-on-critical') args.failOnCritical = true;
  }
  return args;
}

function readJsonSafe(p, fallback) {
  if (!p || !fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function mergeFindings(sastData, dastData) {
  const sastFindings = Array.isArray(sastData.findings) ? sastData.findings : [];
  const dastChecks = Array.isArray(dastData.checks) ? dastData.checks : [];

  // Annotate SAST findings with live DAST verification status where corroborated
  const confirmedTypes = new Set();
  for (const chk of dastChecks) {
    if (chk.status !== 'VULNERABILITY_CONFIRMED') continue;
    if (chk.name.includes('JWT Secret Forgery')) confirmedTypes.add('jwt-fallback');
    if (chk.name.includes('CORS') || chk.name.includes('Security Headers')) confirmedTypes.add('cors-headers');
    if (chk.name.includes('/api/health/python')) confirmedTypes.add('health-info');
    if (chk.name.includes('Account Enumeration')) confirmedTypes.add('user-enum');
    if (chk.name.includes('Rate Limiting')) confirmedTypes.add('rate-limit');
    if (chk.name.includes('Query-String Bearer Token')) confirmedTypes.add('query-token');
    if (chk.name.includes('Unrestricted Upload')) confirmedTypes.add('upload-unrestricted');
    if (chk.name.includes('Stored XSS')) confirmedTypes.add('stored-xss');
  }

  const unified = sastFindings.map((f) => {
    let verification = f.source || 'SAST';
    if (f.vulnerabilityType.includes('JWT Signing Secret') && confirmedTypes.has('jwt-fallback')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('CORS') && confirmedTypes.has('cors-headers')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('/api/health/python') && confirmedTypes.has('health-info')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('Enumeration') && confirmedTypes.has('user-enum')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('Rate Limiting') && confirmedTypes.has('rate-limit')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('Query String') && confirmedTypes.has('query-token')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('Unrestricted File Upload') && confirmedTypes.has('upload-unrestricted')) {
      verification = 'SAST + Live DAST Confirmed';
    } else if (f.vulnerabilityType.includes('Stored Cross-Site Scripting') && confirmedTypes.has('stored-xss')) {
      verification = 'SAST + Live DAST Confirmed';
    }
    return { ...f, source: verification };
  });

  // Sort by severity Critical -> High -> Medium -> Low
  const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  unified.sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));
  return unified.map((f, idx) => ({
    ...f,
    id: `SEC-${String(idx + 1).padStart(2, '0')}`
  }));
}

function computeSecurityScore(codeCounts, depSummary) {
  // Deterministic weighted rubric capped cleanly to [0, 100]:
  // Code & Config findings weight: Critical=14, High=7, Medium=3, Low=1
  // Dependency exposure weight (capped at 20 pts max impact): Critical*4 + High*2 + Medium*0.5
  const codePenalty =
    codeCounts.Critical * 14 +
    codeCounts.High * 7 +
    codeCounts.Medium * 3 +
    codeCounts.Low * 1;
  const depPenaltyRaw =
    (depSummary.critical || 0) * 4 +
    (depSummary.high || 0) * 2 +
    (depSummary.medium || 0) * 0.5;
  const depPenalty = Math.min(20, Math.round(depPenaltyRaw));
  const rawScore = 100 - codePenalty - depPenalty;
  return {
    score: Math.max(0, Math.min(100, Math.round(rawScore))),
    codePenalty,
    depPenalty
  };
}

function mdEscape(val) {
  return String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function loadBaselineMetrics(outDir) {
  const baseExec = path.join(outDir, 'baseline', 'executive-summary.md');
  if (!fs.existsSync(baseExec)) return null;
  const txt = fs.readFileSync(baseExec, 'utf8');
  const getMatch = (re) => {
    const m = txt.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    score: getMatch(/Overall Security Score:\s*\*\*(\d+)\/100\*\*/i),
    Critical: getMatch(/\*\*Critical:\*\*\s*(\d+)/i),
    High: getMatch(/\*\*High:\*\*\s*(\d+)/i),
    Medium: getMatch(/\*\*Medium:\*\*\s*(\d+)/i),
    Low: getMatch(/\*\*Low:\*\*\s*(\d+)/i)
  };
}

function buildComparisonTableMd(baseline, totalCounts, scoreInfo) {
  if (!baseline || baseline.score === null) return '';
  const bTotal = (baseline.Critical || 0) + (baseline.High || 0) + (baseline.Medium || 0) + (baseline.Low || 0);
  const deltaScore = scoreInfo.score - baseline.score;
  let md = `### Before vs. After Security Remediation\n\n`;
  md += `| Metric | Baseline (Phase 1) | Current (Phase 2) | Change |\n`;
  md += `| --- | ---: | ---: | ---: |\n`;
  md += `| **Overall Security Score** | ${baseline.score}/100 | **${scoreInfo.score}/100** | ${deltaScore >= 0 ? '+' : ''}${deltaScore} pts |\n`;
  md += `| **Critical Findings** | ${baseline.Critical} | **${totalCounts.Critical}** | ${totalCounts.Critical - baseline.Critical} |\n`;
  md += `| **High Findings** | ${baseline.High} | **${totalCounts.High}** | ${totalCounts.High - baseline.High} |\n`;
  md += `| **Medium Findings** | ${baseline.Medium} | **${totalCounts.Medium}** | ${totalCounts.Medium - baseline.Medium} |\n`;
  md += `| **Low Findings** | ${baseline.Low} | **${totalCounts.Low}** | ${totalCounts.Low - baseline.Low} |\n`;
  md += `| **Combined Total Findings** | ${bTotal} | **${totalCounts.Total}** | ${totalCounts.Total - bTotal} |\n\n`;
  return md;
}

function buildSecurityReviewMd({ discovery, findings, dastData, depData, codeCounts, depCounts, appDepCounts, toolingDepCounts, gateCounts, totalCounts, scoreInfo, toolsStatus, baseline }) {
  const inv = discovery.backendInventory || {};
  const endpoints = discovery.endpoints || [];
  const deps = depData.dependencies || [];
  const dastChecks = dastData.checks || [];

  const top3 = findings.length > 0
    ? findings.slice(0, 3).map((f, i) => `${i + 1}. **[${f.severity}] ${f.vulnerabilityType}** — \`${f.filePath}\` (${f.endpoint})`)
    : ['No Critical, High, Medium, or Low application findings remain.'];

  let md = `# EndoVision AI — Comprehensive Backend Security Review\n\n`;
  md += `**Generated:** ${new Date().toISOString()}  \n`;
  md += `**Target Stack:** ${inv.framework || 'Unknown'} (${inv.language || 'Unknown'})  \n`;
  md += `**Assessment Scope:** Backend Discovery, API Inventory, SAST, Non-Destructive Isolated DAST, Secret & Dependency Scanning\n\n`;

  md += `# Executive Summary\n\n`;
  md += buildComparisonTableMd(baseline, gateCounts, scoreInfo);
  md += `## Total Findings\n\n`;
  md += `| Scope | Critical | High | Medium | Low | Total |\n`;
  md += `| --- | ---: | ---: | ---: | ---: | ---: |\n`;
  md += `| **Code & API Security Findings (SAST + DAST)** | ${codeCounts.Critical} | ${codeCounts.High} | ${codeCounts.Medium} | ${codeCounts.Low} | ${findings.length} |\n`;
  md += `| **Application & Build Dependencies (Backend / Web / ML)** | ${appDepCounts.Critical} | ${appDepCounts.High} | ${appDepCounts.Medium} | ${appDepCounts.Low} | ${appDepCounts.Total} |\n`;
  if (toolingDepCounts.Total > 0) {
    md += `| **QA / Test Harness Dependencies (Non-Application)** | ${toolingDepCounts.Critical} | ${toolingDepCounts.High} | ${toolingDepCounts.Medium} | ${toolingDepCounts.Low} | ${toolingDepCounts.Total} |\n`;
  }
  md += `| **Application Risk Total (Gate Scope)** | **${gateCounts.Critical}** | **${gateCounts.High}** | **${gateCounts.Medium}** | **${gateCounts.Low}** | **${gateCounts.Total}** |\n\n`;

  md += `- **Critical:** ${gateCounts.Critical} (${codeCounts.Critical} Code/Secrets, ${appDepCounts.Critical} App Dependencies${toolingDepCounts.Critical ? `; ${toolingDepCounts.Critical} in non-app QA tooling` : ''})\n`;
  md += `- **High:** ${gateCounts.High} (${codeCounts.High} Code/API, ${appDepCounts.High} App Dependencies${toolingDepCounts.High ? `; ${toolingDepCounts.High} in non-app QA tooling` : ''})\n`;
  md += `- **Medium:** ${gateCounts.Medium} (${codeCounts.Medium} Code/API, ${appDepCounts.Medium} App Dependencies${toolingDepCounts.Medium ? `; ${toolingDepCounts.Medium} in non-app QA tooling` : ''})\n`;
  md += `- **Low:** ${gateCounts.Low} (${codeCounts.Low} Code, ${appDepCounts.Low} App Dependencies${toolingDepCounts.Low ? `; ${toolingDepCounts.Low} in non-app QA tooling` : ''})\n\n`;

  md += `### Most Critical Risks\n\n`;
  md += `${top3.join('\n')}\n\n`;

  md += `### Overall Security Score\n\n`;
  md += `**${scoreInfo.score}/100**  \n`;
  md += `> Rubric: \`100 - codePenalty(${scoreInfo.codePenalty}) - min(20, depPenalty=${scoreInfo.depPenalty})\` where code weights are Critical=14, High=7, Medium=3, Low=1.\n\n`;

  md += `---\n\n## Phase 1 — Backend Inventory Report\n\n`;
  md += `| Attribute | Observed Implementation |\n`;
  md += `| --- | --- |\n`;
  md += `| **Framework** | ${mdEscape(inv.framework)} |\n`;
  md += `| **Language** | ${mdEscape(inv.language)} |\n`;
  md += `| **Sidecar Runtimes** | ${mdEscape((inv.sidecarStacks || []).join(', ') || 'None')} |\n`;
  md += `| **API Architecture** | ${mdEscape(inv.apiArchitecture)} |\n`;
  md += `| **Authentication Mechanism** | ${mdEscape(inv.authenticationMechanism)} |\n`;
  md += `| **Authorization Model** | ${mdEscape(inv.authorizationModel)} |\n`;
  md += `| **Database Technology** | ${mdEscape(inv.databaseTechnology)} |\n`;
  md += `| **ORM Usage** | ${mdEscape(inv.ormUsage)} |\n`;
  md += `| **API Documentation** | ${mdEscape(inv.apiDocumentation)} |\n`;
  md += `| **Middleware Stack** | ${mdEscape((inv.middleware || []).join('; '))} |\n`;
  md += `| **File Upload Functionality** | ${mdEscape(inv.fileUploadFunctionality)} |\n`;
  md += `| **Session Handling** | ${mdEscape(inv.sessionHandling)} |\n`;
  md += `| **Third-Party Integrations** | ${mdEscape((inv.thirdPartyIntegrations || []).join('; '))} |\n\n`;

  md += `---\n\n## Phase 2 — API Inventory (${endpoints.length} Discovered Routes)\n\n`;
  md += `| ID | Endpoint | HTTP Method | Authentication Required | Expected Roles | Controller / File Path |\n`;
  md += `| --- | --- | --- | --- | --- | --- |\n`;
  for (const ep of endpoints) {
    md += `| ${ep.id} | \`${ep.endpoint}\` | \`${ep.method}\` | ${ep.authRequired ? 'Yes (JWT)' : 'No (Public)'} | ${mdEscape(ep.expectedRoles)} | \`${ep.controllerPath}:${ep.line}\` |\n`;
  }
  md += `\n`;

  md += `---\n\n## Phase 3 & 4 — Detailed Security Findings (${findings.length})\n\n`;
  for (const f of findings) {
    md += `### ${f.id}: [${f.severity}] ${f.vulnerabilityType}\n\n`;
    md += `- **Severity:** ${f.severity}\n`;
    md += `- **Vulnerability Type:** ${f.vulnerabilityType} (${f.cwe})\n`;
    md += `- **File Path:** \`${f.filePath}\`\n`;
    md += `- **Endpoint:** \`${f.endpoint}\`\n`;
    md += `- **Detection Source:** ${f.source}\n\n`;
    md += `**Description:**  \n${f.description}\n\n`;
    md += `**Exploitation Scenario:**  \n${f.exploitationScenario}\n\n`;
    md += `**Impact:**  \n${f.impact}\n\n`;
    md += `**Recommended Fix:**  \n${f.recommendedFix}\n\n`;
    md += `---\n\n`;
  }

  md += `## Phase 4 — Non-Destructive Live DAST Probe Results\n\n`;
  md += `**Target:** \`${dastData.target || 'Not Executed'}\` (${dastData.mode || 'N/A'})  \n\n`;
  md += `| Probe | Outcome | Observed Evidence |\n`;
  md += `| --- | --- | --- |\n`;
  for (const c of dastChecks) {
    md += `| ${mdEscape(c.name)} | **${c.status}** | ${mdEscape(c.details)} |\n`;
  }
  md += `\n`;

  md += `## Phase 5 — Tooling & Dependency Scan Coverage\n\n`;
  if (toolsStatus) {
    md += `| Scanner / Tool | Status | Notes |\n`;
    md += `| --- | --- | --- |\n`;
    for (const t of toolsStatus) {
      md += `| **${mdEscape(t.tool)}** | ${mdEscape(t.status)} | ${mdEscape(t.notes)} |\n`;
    }
    md += `\n`;
  }
  md += `See [dependency-report.md](./dependency-report.md) for the complete package-level CVE and GHSA breakdown (${deps.length} vulnerable packages identified across npm and Python PyPI runtimes).\n`;

  return md;
}

function buildExecutiveSummaryMd({ discovery, findings, depData, codeCounts, depCounts, appDepCounts, toolingDepCounts, gateCounts, totalCounts, scoreInfo, toolsStatus, baseline }) {
  const inv = discovery.backendInventory || {};
  const deps = depData.dependencies || [];
  let md = `# Executive Summary — EndoVision AI Backend Security Assessment\n\n`;
  md += `**Date:** ${new Date().toISOString()}  \n`;
  md += `**Primary Backend:** ${inv.framework || 'Unknown'} (${inv.language || 'Unknown'})  \n`;
  md += `**Endpoints Discovered:** ${(discovery.endpoints || []).length}\n\n`;
  md += `## Overall Security Score: **${scoreInfo.score}/100**\n\n`;
  md += buildComparisonTableMd(baseline, gateCounts, scoreInfo);
  md += `## Total Findings (Application Scope)\n\n`;
  md += `- **Critical:** ${gateCounts.Critical} (${codeCounts.Critical} Application/Secret, ${appDepCounts.Critical} App Dependencies${toolingDepCounts.Critical ? `; ${toolingDepCounts.Critical} QA/Test Harness non-app` : ''})\n`;
  md += `- **High:** ${gateCounts.High} (${codeCounts.High} Application/API, ${appDepCounts.High} App Dependencies${toolingDepCounts.High ? `; ${toolingDepCounts.High} QA/Test Harness non-app` : ''})\n`;
  md += `- **Medium:** ${gateCounts.Medium} (${codeCounts.Medium} Application/API, ${appDepCounts.Medium} App Dependencies${toolingDepCounts.Medium ? `; ${toolingDepCounts.Medium} QA/Test Harness non-app` : ''})\n`;
  md += `- **Low:** ${gateCounts.Low} (${codeCounts.Low} Application, ${appDepCounts.Low} App Dependencies${toolingDepCounts.Low ? `; ${toolingDepCounts.Low} QA/Test Harness non-app` : ''})\n\n`;
  md += `## Top Remaining Findings\n\n`;
  if (findings.length === 0) {
    md += `No remaining application-level SAST/DAST findings.\n`;
  } else {
    findings.slice(0, 5).forEach((f, idx) => {
      md += `${idx + 1}. **[${f.severity}] ${f.vulnerabilityType}** — \`${f.filePath}\` (\`${f.endpoint}\`)\n`;
    });
  }
  const appCritDeps = deps.filter((d) => d.severity === 'Critical' && d.isAppScope !== false);
  const toolingCritDeps = deps.filter((d) => d.severity === 'Critical' && d.isAppScope === false);
  if (appCritDeps.length) {
    md += `\n### Critical Application Dependency Exposures\n\n`;
    for (const d of appCritDeps) {
      md += `- **${d.packageName}@${d.installedVersion}** (${d.ecosystem}): ${d.advisoryIds} — ${d.fixAvailable}\n`;
    }
  } else {
    md += `\n### Critical Application Dependency Exposures\n\nNone (0 Critical application dependency vulnerabilities remaining).\n`;
  }
  if (toolingCritDeps.length) {
    md += `\n### Critical Non-Application QA / Test Harness Exposures (Informational)\n\n`;
    for (const d of toolingCritDeps) {
      md += `- **${d.packageName}@${d.installedVersion}** (${d.ecosystem} — ${d.dependencyScope}): ${d.advisoryIds} — ${d.fixAvailable}\n`;
    }
  }
  if (baseline) {
    md += `\n_Baseline Phase 1 report is preserved in \`./baseline/\` and detailed diff/evidence is recorded in \`./remediation-comparison.md\`._\n`;
  }
  if (toolsStatus) {
    md += `\n## Scan Execution Transparency\n\n`;
    for (const t of toolsStatus) {
      md += `- **${t.tool}:** ${t.status} — ${t.notes}\n`;
    }
  }
  return md;
}

function buildDependencyReportMd({ depData, toolsStatus }) {
  const deps = depData.dependencies || [];
  const s = depData.summary || {};
  const appC = s.appCounts || {};
  const toolC = s.toolingCounts || {};
  let md = `# EndoVision AI — Dependency & Supply-Chain Vulnerability Report\n\n`;
  md += `**Generated:** ${new Date().toISOString()}  \n`;
  md += `**Ecosystems Scanned:** Node.js/npm (\`backend/\`, \`web/\` & lockfiles), Python PyPI (${s.pythonScannedCount || 0} audited packages)\n\n`;
  md += `## Summary Counts\n\n`;
  md += `- **Deduplicated Vulnerable Packages (All Targets):** ${deps.length} (Critical: ${s.critical || 0}, High: ${s.high || 0}, Medium: ${s.medium || 0}, Low: ${s.low || 0})\n`;
  md += `- **Application & Build Scope (` + '`backend/`, `web/`, `backend/ml/`' + `):** Critical: ${appC.critical ?? (s.critical || 0)} | High: ${appC.high ?? (s.high || 0)} | Medium: ${appC.medium ?? (s.medium || 0)} | Low: ${appC.low ?? (s.low || 0)}\n`;
  if ((toolC.total || 0) > 0) {
    md += `- **QA / Test Harness Scope (Non-Application):** ${toolC.total} packages (Critical: ${toolC.critical || 0}, High: ${toolC.high || 0}, Medium: ${toolC.medium || 0}, Low: ${toolC.low || 0})\n`;
  }
  md += `\n`;

  if (toolsStatus) {
    md += `## Scanner Execution Status\n\n`;
    for (const t of toolsStatus) {
      md += `- **${t.tool}** (${t.status}): ${t.notes}\n`;
    }
    md += `\n`;
  }

  md += `## Vulnerable Packages Inventory\n\n`;
  md += `| ID | Ecosystem | Package | Installed | Scope | Severity | Advisory IDs (CVE / GHSA) | Summary | Recommended Fix |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const d of deps) {
    md += `| ${d.id} | ${mdEscape(d.ecosystem)} | \`${d.packageName}\` | \`${d.installedVersion}\` | ${mdEscape(d.dependencyScope)} | **${d.severity}** | ${mdEscape(d.advisoryIds)} | ${mdEscape(d.summary)} | ${mdEscape(d.fixAvailable)} |\n`;
  }
  md += `\n`;
  return md;
}

function styleHeaderRow(row, colorArgb = 'FF1E3A8A') {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
    };
  });
}

function applySeverityStyle(cell, sev) {
  const fills = {
    Critical: { bg: 'FFFEE2E2', fg: 'FF991B1B' },
    High: { bg: 'FFFFEDD5', fg: 'FF9A3412' },
    Medium: { bg: 'FFFEF3C7', fg: 'FF92400E' },
    Low: { bg: 'FFE0F2FE', fg: 'FF075985' }
  };
  const st = fills[sev];
  if (!st) return;
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.bg } };
  cell.font = { bold: true, color: { argb: st.fg } };
}

async function writeWorkbook(ExcelJS, filePath, { discovery, findings, depData, codeCounts, depCounts, appDepCounts, toolingDepCounts, gateCounts, totalCounts, scoreInfo, dastData, baseline }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EndoVision AI Security Assessment Toolkit';
  wb.created = new Date();

  // Sheet 1: Security Findings
  const s1 = wb.addWorksheet('Security Findings', { views: [{ state: 'frozen', ySplit: 1 }] });
  s1.columns = [
    { header: 'Finding ID', key: 'id', width: 12 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Category', key: 'category', width: 26 },
    { header: 'Vulnerability Type', key: 'vulnerabilityType', width: 38 },
    { header: 'CWE', key: 'cwe', width: 18 },
    { header: 'File Path', key: 'filePath', width: 28 },
    { header: 'Endpoint', key: 'endpoint', width: 32 },
    { header: 'Description', key: 'description', width: 48 },
    { header: 'Exploitation Scenario', key: 'exploitationScenario', width: 46 },
    { header: 'Impact', key: 'impact', width: 38 },
    { header: 'Recommended Fix', key: 'recommendedFix', width: 46 },
    { header: 'Source', key: 'source', width: 22 }
  ];
  styleHeaderRow(s1.getRow(1));
  for (const f of findings) {
    const row = s1.addRow(f);
    row.alignment = { vertical: 'top', wrapText: true };
    applySeverityStyle(row.getCell('severity'), f.severity);
  }
  s1.autoFilter = { from: 'A1', to: 'L1' };

  // Sheet 2: Endpoint Inventory
  const s2 = wb.addWorksheet('Endpoint Inventory', { views: [{ state: 'frozen', ySplit: 1 }] });
  s2.columns = [
    { header: 'Endpoint ID', key: 'id', width: 14 },
    { header: 'Endpoint', key: 'endpoint', width: 32 },
    { header: 'HTTP Method', key: 'method', width: 14 },
    { header: 'Authentication Required', key: 'authRequiredText', width: 22 },
    { header: 'Expected Roles', key: 'expectedRoles', width: 42 },
    { header: 'Controller / File Path', key: 'controllerLoc', width: 28 },
    { header: 'Notes', key: 'notes', width: 44 }
  ];
  styleHeaderRow(s2.getRow(1), 'FF0F766E');
  for (const ep of discovery.endpoints || []) {
    const row = s2.addRow({
      id: ep.id,
      endpoint: ep.endpoint,
      method: ep.method,
      authRequiredText: ep.authRequired ? 'Yes (JWT)' : 'No (Public)',
      expectedRoles: ep.expectedRoles,
      controllerLoc: `${ep.controllerPath}:${ep.line}`,
      notes: ep.notes || ''
    });
    row.alignment = { vertical: 'top', wrapText: true };
  }
  s2.autoFilter = { from: 'A1', to: 'G1' };

  // Sheet 3: Dependency Vulnerabilities
  const s3 = wb.addWorksheet('Dependency Vulnerabilities', { views: [{ state: 'frozen', ySplit: 1 }] });
  s3.columns = [
    { header: 'Dep ID', key: 'id', width: 12 },
    { header: 'Ecosystem', key: 'ecosystem', width: 26 },
    { header: 'Package Name', key: 'packageName', width: 24 },
    { header: 'Installed Version', key: 'installedVersion', width: 16 },
    { header: 'Scope', key: 'dependencyScope', width: 18 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Advisory IDs (CVE / GHSA)', key: 'advisoryIds', width: 38 },
    { header: 'CWE', key: 'cwe', width: 20 },
    { header: 'CVSS', key: 'cvss', width: 12 },
    { header: 'Vulnerable Range', key: 'vulnerableRange', width: 22 },
    { header: 'Summary', key: 'summary', width: 46 },
    { header: 'Recommended Fix', key: 'fixAvailable', width: 36 }
  ];
  styleHeaderRow(s3.getRow(1), 'FF7C2D12');
  for (const d of depData.dependencies || []) {
    const row = s3.addRow(d);
    row.alignment = { vertical: 'top', wrapText: true };
    applySeverityStyle(row.getCell('severity'), d.severity);
  }
  s3.autoFilter = { from: 'A1', to: 'L1' };

  // Sheet 4: Risk Summary
  const s4 = wb.addWorksheet('Risk Summary');
  s4.columns = [
    { header: 'Metric / Risk Category', key: 'metric', width: 36 },
    { header: 'Code / API Findings', key: 'codeVal', width: 22 },
    { header: 'Dependency Findings', key: 'depVal', width: 22 },
    { header: 'Combined / Details', key: 'details', width: 52 }
  ];
  styleHeaderRow(s4.getRow(1), 'FF0F172A');

  const inv = discovery.backendInventory || {};
  const dastSummary = dastData.summary || {};
  const rows = [
    { metric: 'Overall Security Score', codeVal: `${scoreInfo.score}/100`, depVal: '-', details: `Code Penalty: -${scoreInfo.codePenalty} pts | App Dependency Penalty: -${scoreInfo.depPenalty} pts` },
    { metric: 'Critical Findings (App Scope)', codeVal: codeCounts.Critical, depVal: appDepCounts.Critical, details: `${gateCounts.Critical} App Critical (${toolingDepCounts.Critical} in non-app QA tooling)` },
    { metric: 'High Findings (App Scope)', codeVal: codeCounts.High, depVal: appDepCounts.High, details: `${gateCounts.High} App High (${toolingDepCounts.High} in non-app QA tooling)` },
    { metric: 'Medium Findings (App Scope)', codeVal: codeCounts.Medium, depVal: appDepCounts.Medium, details: `${gateCounts.Medium} App Medium (${toolingDepCounts.Medium} in non-app QA tooling)` },
    { metric: 'Low Findings (App Scope)', codeVal: codeCounts.Low, depVal: appDepCounts.Low, details: `${gateCounts.Low} App Low (${toolingDepCounts.Low} in non-app QA tooling)` },
    { metric: 'Total Findings (App Scope / All Deduplicated)', codeVal: findings.length, depVal: `${appDepCounts.Total} / ${(depData.dependencies || []).length}`, details: `${gateCounts.Total} App Scope | ${totalCounts.Total} All Scanned (${depData.summary?.pythonScannedCount || 0} Python pkgs audited)` },
    { metric: 'Detected Backend Stack', codeVal: inv.framework || 'Unknown', depVal: inv.language || 'Unknown', details: (inv.sidecarStacks || []).join(', ') || 'None' },
    { metric: 'Discovered API Endpoints', codeVal: (discovery.endpoints || []).length, depVal: '-', details: `${(discovery.endpoints || []).filter((e) => !e.authRequired).length} Public / ${(discovery.endpoints || []).filter((e) => e.authRequired).length} Authenticated` },
    { metric: 'Non-Destructive DAST Probes', codeVal: dastSummary.totalProbes || 0, depVal: dastSummary.confirmedIssues || 0, details: `${dastSummary.confirmedIssues || 0} confirmed issues, ${dastSummary.passedControls || 0} passed controls (isolated instance)` },
    ...(baseline ? [
      { metric: 'Baseline Phase 1 Score -> Current Score', codeVal: `${baseline.score}/100`, depVal: `${scoreInfo.score}/100`, details: `Improvement: +${scoreInfo.score - baseline.score} pts` },
      { metric: 'Baseline Critical -> Current App Critical', codeVal: baseline.Critical, depVal: gateCounts.Critical, details: `Reduced by ${baseline.Critical - gateCounts.Critical}` },
      { metric: 'Baseline High -> Current App High', codeVal: baseline.High, depVal: gateCounts.High, details: `Reduced by ${baseline.High - gateCounts.High}` }
    ] : [])
  ];
  for (const r of rows) {
    const row = s4.addRow(r);
    row.alignment = { vertical: 'middle', wrapText: true };
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await wb.xlsx.writeFile(filePath);
}

async function main() {
  const args = parseArgs(process.argv);
  const outDir = args.outDir || path.join(args.root, 'Vulnerability Test Results');
  fs.mkdirSync(outDir, { recursive: true });

  const discovery = readJsonSafe(args.discovery, { backendInventory: {}, endpoints: [] });
  const sastData = readJsonSafe(args.sast, { findings: [] });
  const dastData = readJsonSafe(args.dast, { checks: [], findings: [], summary: {} });
  const depData = readJsonSafe(args.deps, { dependencies: [], summary: {} });
  const toolsStatus = readJsonSafe(args.toolsStatus, null);

  const findings = mergeFindings(sastData, dastData);
  const countBy = (arr, key = 'severity') => ({
    Critical: arr.filter((x) => x[key] === 'Critical').length,
    High: arr.filter((x) => x[key] === 'High').length,
    Medium: arr.filter((x) => x[key] === 'Medium').length,
    Low: arr.filter((x) => x[key] === 'Low').length
  });

  const codeCounts = countBy(findings);
  const allDeps = depData.dependencies || [];
  const appDeps = allDeps.filter((d) => d.isAppScope !== false);
  const toolingDeps = allDeps.filter((d) => d.isAppScope === false);
  const depCounts = countBy(allDeps);
  const appDepCounts = { ...countBy(appDeps), Total: appDeps.length };
  const toolingDepCounts = { ...countBy(toolingDeps), Total: toolingDeps.length };
  const gateCounts = {
    Critical: codeCounts.Critical + appDepCounts.Critical,
    High: codeCounts.High + appDepCounts.High,
    Medium: codeCounts.Medium + appDepCounts.Medium,
    Low: codeCounts.Low + appDepCounts.Low,
    Total: findings.length + appDeps.length
  };
  const totalCounts = {
    Critical: codeCounts.Critical + depCounts.Critical,
    High: codeCounts.High + depCounts.High,
    Medium: codeCounts.Medium + depCounts.Medium,
    Low: codeCounts.Low + depCounts.Low,
    Total: findings.length + allDeps.length
  };
  const scoreSummaryInput = depData.summary && depData.summary.appCounts
    ? depData.summary.appCounts
    : {
      critical: appDepCounts.Critical,
      high: appDepCounts.High,
      medium: appDepCounts.Medium,
      low: appDepCounts.Low
    };
  const scoreInfo = computeSecurityScore(codeCounts, scoreSummaryInput);

  const baseline = loadBaselineMetrics(outDir);
  const context = {
    discovery,
    findings,
    dastData,
    depData,
    codeCounts,
    depCounts,
    appDepCounts,
    toolingDepCounts,
    gateCounts,
    totalCounts,
    scoreInfo,
    toolsStatus,
    baseline
  };

  fs.writeFileSync(path.join(outDir, 'security-review.md'), buildSecurityReviewMd(context));
  const execMd = buildExecutiveSummaryMd(context);
  fs.writeFileSync(path.join(outDir, 'executive-summary.md'), execMd);
  fs.writeFileSync(path.join(outDir, 'dependency-report.md'), buildDependencyReportMd(context));

  const ExcelJS = loadExcelJS(args.root);
  await writeWorkbook(ExcelJS, path.join(outDir, 'endpoint-inventory.xlsx'), context);
  await writeWorkbook(ExcelJS, path.join(outDir, 'findings.xlsx'), context);

  if (args.summaryOut) {
    fs.mkdirSync(path.dirname(args.summaryOut), { recursive: true });
    fs.writeFileSync(args.summaryOut, execMd);
  }

  console.log(JSON.stringify({
    outDir,
    score: scoreInfo.score,
    codeFindings: findings.length,
    dependencyFindings: allDeps.length,
    appDependencyFindings: appDeps.length,
    toolingDependencyFindings: toolingDeps.length,
    criticalAppTotal: gateCounts.Critical,
    criticalAllTotal: totalCounts.Critical,
    highAppTotal: gateCounts.High,
    mediumAppTotal: gateCounts.Medium,
    lowAppTotal: gateCounts.Low
  }));

  if (args.failOnCritical && gateCounts.Critical > 0) {
    console.error(`CRITICAL APPLICATION VULNERABILITIES DETECTED (${gateCounts.Critical}). Exiting with non-zero status per policy.`);
    process.exit(2);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Report generation failed:', err);
    process.exit(1);
  });
}
module.exports = { mergeFindings, computeSecurityScore };
