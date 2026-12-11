#!/usr/bin/env node
/**
 * Unified Stack-Agnostic DevSecOps Orchestrator
 * Runs Phases 1–8 end-to-end:
 *  1. Backend & API auto-discovery
 *  2. SAST + Secret scanning (merging optional Semgrep / Gitleaks JSON)
 *  3. Dependency scanning (npm audit / PyPI OSV / Trivy JSON)
 *  4. Non-destructive DAST (against --target URL or isolated local backend)
 *  5. Markdown + Excel report generation in "Vulnerability Test Results/"
 *  6. Exit code 2 ONLY on Critical vulnerabilities when --fail-on-critical is set
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

function parseArgs(argv) {
  const args = {
    root: process.cwd(),
    outDir: null,
    target: null,
    spawnIsolatedNode: null,
    semgrepJson: null,
    gitleaksJson: null,
    trivyJson: null,
    npmAudit: null,
    pythonOsv: null,
    summaryOut: null,
    failOnCritical: false,
    skipDast: false
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root' && argv[i + 1]) args.root = path.resolve(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
    else if (a === '--target' && argv[i + 1]) args.target = argv[++i];
    else if (a === '--spawn-isolated-node' && argv[i + 1]) args.spawnIsolatedNode = path.resolve(argv[++i]);
    else if (a === '--semgrep-json' && argv[i + 1]) args.semgrepJson = path.resolve(argv[++i]);
    else if (a === '--gitleaks-json' && argv[i + 1]) args.gitleaksJson = path.resolve(argv[++i]);
    else if (a === '--trivy-json' && argv[i + 1]) args.trivyJson = path.resolve(argv[++i]);
    else if (a === '--npm-audit' && argv[i + 1]) args.npmAudit = path.resolve(argv[++i]);
    else if (a === '--python-osv' && argv[i + 1]) args.pythonOsv = path.resolve(argv[++i]);
    else if (a === '--summary-out' && argv[i + 1]) args.summaryOut = path.resolve(argv[++i]);
    else if (a === '--fail-on-critical') args.failOnCritical = true;
    else if (a === '--skip-dast') args.skipDast = true;
  }
  return args;
}

function runNodeScript(scriptName, scriptArgs) {
  const res = spawnSync(process.execPath, [path.join(__dirname, scriptName), ...scriptArgs], {
    stdio: 'inherit'
  });
  return res.status;
}

function main() {
  const args = parseArgs(process.argv);
  const workTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-pipeline-'));
  const discoveryJson = path.join(workTmp, 'discovery.json');
  const sastJson = path.join(workTmp, 'sast.json');
  const depsJson = path.join(workTmp, 'deps.json');
  const dastJson = path.join(workTmp, 'dast.json');

  try {
    console.log('[1/5] Running backend discovery & endpoint inventory...');
    if (runNodeScript('detect-stack.js', ['--root', args.root, '--out', discoveryJson]) !== 0) {
      process.exit(1);
    }

    console.log('[2/5] Running portable SAST & secret analysis...');
    const sastArgs = ['--root', args.root, '--out', sastJson];
    if (args.semgrepJson) sastArgs.push('--semgrep-json', args.semgrepJson);
    if (args.gitleaksJson) sastArgs.push('--gitleaks-json', args.gitleaksJson);
    if (runNodeScript('sast-scan.js', sastArgs) !== 0) {
      process.exit(1);
    }

    console.log('[3/5] Running dependency vulnerability normalizer...');
    const depArgs = ['--root', args.root, '--out', depsJson];
    if (args.npmAudit) depArgs.push('--npm-audit', args.npmAudit);
    if (args.pythonOsv) depArgs.push('--python-osv', args.pythonOsv);
    if (args.trivyJson) depArgs.push('--trivy-json', args.trivyJson);
    if (runNodeScript('dependency-scan.js', depArgs) !== 0) {
      process.exit(1);
    }

    const discovery = JSON.parse(fs.readFileSync(discoveryJson, 'utf8'));
    if (!args.skipDast) {
      let isolatedEntry = args.spawnIsolatedNode;
      if (!args.target && !isolatedEntry && discovery.primaryStack && /Express/i.test(discovery.primaryStack.framework)) {
        const candidate = path.join(args.root, discovery.primaryStack.baseDir || '', 'server.js');
        if (fs.existsSync(candidate)) isolatedEntry = candidate;
      }

      if (args.target) {
        console.log(`[4/5] Running read-only DAST probes against ${args.target}...`);
        runNodeScript('api-security-check.js', ['--target', args.target, '--read-only', '--out', dastJson]);
      } else if (isolatedEntry) {
        console.log(`[4/5] Running isolated non-destructive DAST against ${isolatedEntry}...`);
        runNodeScript('api-security-check.js', ['--spawn-isolated-node', isolatedEntry, '--out', dastJson]);
      } else {
        console.log('[4/5] No live target or isolated Node server configured; skipping DAST.');
      }
    } else {
      console.log('[4/5] Skipping DAST (--skip-dast enabled).');
    }

    console.log('[5/5] Generating Markdown reports and Excel workbooks...');
    const genArgs = [
      '--root', args.root,
      '--discovery', discoveryJson,
      '--sast', sastJson,
      '--deps', depsJson,
      '--out-dir', args.outDir || path.join(args.root, 'Vulnerability Test Results')
    ];
    if (fs.existsSync(dastJson)) genArgs.push('--dast', dastJson);
    if (args.summaryOut) genArgs.push('--summary-out', args.summaryOut);
    if (args.failOnCritical) genArgs.push('--fail-on-critical');

    const exitCode = runNodeScript('generate-reports.js', genArgs);
    process.exit(exitCode);
  } finally {
    try { fs.rmSync(workTmp, { recursive: true, force: true }); } catch {}
  }
}

if (require.main === module) main();
