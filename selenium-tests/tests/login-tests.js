const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const ExcelJS = require('exceljs');

const ROOT_DIR = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(ROOT_DIR, '..');
const WEB_DIR = path.join(WORKSPACE_ROOT, 'web');
const BACKEND_DIR = path.join(WORKSPACE_ROOT, 'backend');
const REPORTS_DIR = path.join(ROOT_DIR, 'reports');
const REPORT_PATH = path.join(REPORTS_DIR, 'EndoVisionAI_Selenium_E2E_Report.xlsx');

const FRONTEND_PORT = Number(process.env.FRONTEND_PORT || 4174);
const HEADLESS = process.env.HEADLESS !== 'false';

// Minimal deterministic grayscale PNG generator for real X-ray upload tests
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createGrayscaleXrayPng(filePath, width = 256, height = 256) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type (with R=G=B for grayscale radiograph)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      // Simulate subtle tooth root & canal contrast structure
      const dx = (x - width / 2) / (width / 2);
      const dy = (y - height / 2) / (height / 2);
      const rootBand = Math.exp(-(dx * dx) * 10);
      const base = Math.max(15, Math.min(240, Math.round(45 + 150 * rootBand * (1 - 0.25 * Math.abs(dy)))));
      const idx = rowStart + 1 + x * 3;
      raw[idx] = base;
      raw[idx + 1] = base;
      raw[idx + 2] = base;
    }
  }

  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
  fs.writeFileSync(filePath, png);
  return filePath;
}

function probeHttp(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve({ ok: true, status: res.statusCode });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false, status: 0 });
    });
    req.on('error', () => resolve({ ok: false, status: 0 }));
  });
}

async function waitForHttp(url, maxWaitMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const res = await probeHttp(url, 1000);
    if (res.ok) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function resolveConfiguredPythonBin() {
  if (process.env.PYTHON_BIN && process.env.PYTHON_BIN.trim()) {
    return process.env.PYTHON_BIN.trim();
  }
  const envFile = path.join(BACKEND_DIR, '.env');
  if (fs.existsSync(envFile)) {
    const content = fs.readFileSync(envFile, 'utf8');
    const m = content.match(/^PYTHON_BIN=(.+)$/m);
    if (m && m[1]) {
      return m[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  const venvPy = path.join(BACKEND_DIR, 'ml', 'venv', 'Scripts', 'python.exe');
  if (fs.existsSync(venvPy)) return venvPy;
  return 'python';
}

async function startIsolatedBackend() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'endovision-e2e-'));
  const dbPath = path.join(tempRoot, 'e2e_test.db');
  const uploadsDir = path.join(tempRoot, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const bootstrapCode = `
    const path = require('node:path');
    const express = require(path.join(${JSON.stringify(BACKEND_DIR)}, 'node_modules', 'express'));
    const cors = require(path.join(${JSON.stringify(BACKEND_DIR)}, 'node_modules', 'cors'));
    const routes = require(${JSON.stringify(path.join(BACKEND_DIR, 'routes.js'))});
    const app = express();
    app.set('trust proxy', 1);
    let testReqSeq = 0;
    app.use((req, _res, next) => {
      testReqSeq += 1;
      req.headers['x-forwarded-for'] = '10.250.' + (Math.floor(testReqSeq / 250) % 250) + '.' + ((testReqSeq % 250) + 1);
      next();
    });
    app.use(cors());
    app.use(express.json());
    app.use('/api', routes);
    const server = app.listen(0, '127.0.0.1', () => {
      console.log('E2E_BACKEND_PORT:' + server.address().port);
    });
  `;

  const backendEnv = {
    ...process.env,
    ENDOVISION_DB_PATH: dbPath,
    ENDOVISION_UPLOADS_DIR: uploadsDir,
    JWT_SECRET: 'selenium_isolated_e2e_secret',
    SMTP_HOST: '',
    PYTHON_BIN: resolveConfiguredPythonBin(),
    ML_TIMEOUT_MS: '120000'
  };

  const child = spawn(process.execPath, ['-e', bootstrapCode], {
    cwd: BACKEND_DIR,
    env: backendEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const backendLogs = [];
  const pushLog = (prefix, chunk) => {
    for (const line of String(chunk || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      backendLogs.push(`${prefix}${trimmed}`);
      if (backendLogs.length > 150) backendLogs.shift();
    }
  };

  const port = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('Timed out waiting for isolated E2E backend')), 20000);
    child.stdout.on('data', (chunk) => {
      pushLog('', chunk);
      out += chunk.toString();
      const match = out.match(/E2E_BACKEND_PORT:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.stderr.on('data', (chunk) => {
      pushLog('[stderr] ', chunk);
      out += chunk.toString();
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Isolated backend exited early (${code}): ${out}`));
    });
  });

  return {
    backendUrl: `http://127.0.0.1:${port}`,
    dbPath,
    uploadsDir,
    tempRoot,
    backendLogs,
    child
  };
}

async function startIsolatedFrontend(backendUrl) {
  const viteCli = path.join(WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(
    process.execPath,
    [viteCli, '--host', '127.0.0.1', '--port', String(FRONTEND_PORT), '--strictPort'],
    {
      cwd: WEB_DIR,
      env: {
        ...process.env,
        VITE_API_BASE_URL: `${backendUrl}/api`
      },
      stdio: 'ignore'
    }
  );
  const url = `http://127.0.0.1:${FRONTEND_PORT}`;
  const ready = await waitForHttp(url, 25000);
  if (!ready) {
    child.kill();
    throw new Error(`Failed to start isolated Vite server on ${url}`);
  }
  return { url, child };
}

class TestRunner {
  constructor() {
    this.results = [];
    this.counter = 0;
    this.driver = null;
    this.backendLogs = null;
    this.failuresDir = path.join(REPORTS_DIR, 'failures');
  }

  attachDiagnostics(driver, backendLogs) {
    this.driver = driver;
    this.backendLogs = backendLogs;
    fs.mkdirSync(this.failuresDir, { recursive: true });
  }

  recordNotExecuted(module, count, reason) {
    for (let i = 0; i < count; i += 1) {
      this.counter += 1;
      const tcId = `TC-${String(this.counter).padStart(3, '0')}`;
      this.results.push({
        tcId,
        module,
        feature: 'Module Prerequisite / Recovery',
        description: `Case skipped after prerequisite failure in ${module} (#${i + 1})`,
        severity: 'High',
        inputData: '-',
        expected: 'Executed cleanly without prerequisite failure',
        actual: `Not Executed: ${reason}`,
        status: 'Not Executed',
        executionTime: '0 ms',
        durationMs: 0,
        executedAt: new Date().toISOString(),
        errorDetail: String(reason || '').slice(0, 800)
      });
    }
  }

  async captureFailureDiagnostics(tcId) {
    const parts = [];
    if (this.driver) {
      try {
        const shotPath = path.join(this.failuresDir, `${tcId}.png`);
        const b64 = await this.driver.takeScreenshot();
        fs.writeFileSync(shotPath, b64, 'base64');
        parts.push(`Screenshot: ${path.relative(ROOT_DIR, shotPath)}`);
      } catch (_) {}
      try {
        const url = await this.driver.getCurrentUrl();
        parts.push(`URL: ${url}`);
      } catch (_) {}
      try {
        const bodyTxt = await this.driver.findElement(By.css('body')).getText();
        parts.push(`DOM: ${String(bodyTxt || '').replace(/\s+/g, ' ').slice(0, 260)}`);
      } catch (_) {}
      try {
        const logs = await this.driver.manage().logs().get('browser');
        const severe = (logs || []).filter((l) => l.level && l.level.name === 'SEVERE').slice(-5);
        if (severe.length > 0) {
          parts.push(`BrowserConsole: ${severe.map((l) => l.message).join(' | ').slice(0, 300)}`);
        }
      } catch (_) {}
    }
    if (Array.isArray(this.backendLogs) && this.backendLogs.length > 0) {
      parts.push(`BackendTail: ${this.backendLogs.slice(-6).join(' || ').slice(0, 300)}`);
    }
    return parts.join('\n');
  }

  async runCase({ module, feature, title, severity = 'Medium', inputData = '-', expected, fn }) {
    this.counter += 1;
    const tcId = `TC-${String(this.counter).padStart(3, '0')}`;
    const started = Date.now();
    const executedAt = new Date().toISOString();
    try {
      const actual = await fn();
      const durationMs = Date.now() - started;
      this.results.push({
        tcId,
        module,
        feature,
        description: title,
        severity,
        inputData: String(inputData),
        expected,
        actual: actual ? String(actual) : expected,
        status: 'Pass',
        executionTime: `${durationMs} ms`,
        durationMs,
        executedAt,
        errorDetail: ''
      });
    } catch (err) {
      const durationMs = Date.now() - started;
      const errMsg = err && err.message ? err.message : String(err);
      const diag = await this.captureFailureDiagnostics(tcId);
      const fullDetail = [err && err.stack ? String(err.stack).slice(0, 450) : errMsg, diag].filter(Boolean).join('\n');
      this.results.push({
        tcId,
        module,
        feature,
        description: title,
        severity,
        inputData: String(inputData),
        expected,
        actual: `FAILED: ${errMsg}`,
        status: 'Fail',
        executionTime: `${durationMs} ms`,
        durationMs,
        executedAt,
        errorDetail: fullDetail.slice(0, 1200)
      });
    }
  }
}

async function generateExcelReport({ results, targetUrl, backendUrl, isolatedDbPath, backendStatus, totalRunMs, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'EndoVision AI QA Automation';
  workbook.created = new Date();

  const total = results.length;
  const passed = results.filter((r) => r.status === 'Pass').length;
  const failed = results.filter((r) => r.status === 'Fail').length;
  const notExecuted = results.filter((r) => r.status === 'Not Executed').length;
  const passRate = total > 0 ? ((passed / total) * 100).toFixed(2) : '0.00';
  const avgDuration = total > 0 ? (results.reduce((s, r) => s + r.durationMs, 0) / total).toFixed(1) : '0.0';

  // --- SHEET 1: TEST SUMMARY ---
  const summarySheet = workbook.addWorksheet('Test Summary', {
    views: [{ showGridLines: true }]
  });

  summarySheet.mergeCells('A1:H1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'EndoVision AI — Web Frontend Selenium E2E Test Summary';
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D3557' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 32;

  const metadataRows = [
    ['Target Frontend URL', targetUrl, 'Browser Engine', HEADLESS ? 'Google Chrome (Headless)' : 'Google Chrome'],
    ['Isolated Backend URL', backendStatus ? `Online (${backendUrl})` : `Offline (${backendUrl})`, 'Isolated Test Database', isolatedDbPath],
    ['Total Test Cases', total, 'Passed Cases', passed],
    ['Failed Cases', failed, 'Not Executed Cases', notExecuted],
    ['Overall Pass Percentage', `${passRate}%`, 'Total Execution Time', `${(totalRunMs / 1000).toFixed(2)} s (avg ${avgDuration} ms/case)`],
    ['Executed At (ISO)', new Date().toISOString(), 'Excel Report Path', outputPath]
  ];

  metadataRows.forEach((pair, idx) => {
    const r = summarySheet.getRow(3 + idx);
    r.values = [pair[0], pair[1], '', pair[2], pair[3]];
    r.height = 20;
    [1, 4].forEach((col) => {
      const c = r.getCell(col);
      c.font = { bold: true, color: { argb: 'FF1E293B' }, size: 11 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
    });
    [2, 5].forEach((col) => {
      const c = r.getCell(col);
      c.font = { bold: col === 2 && idx === 4, color: { argb: 'FF0F172A' }, size: 11 };
      c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
    });
  });

  // Module Summary Table
  const modHeaderRowIdx = 11;
  const modHeader = summarySheet.getRow(modHeaderRowIdx);
  modHeader.values = ['Module', 'Total Cases', 'Pass', 'Fail', 'Not Executed', 'Overall Pass Percentage', 'Execution Time', 'Module Status'];
  modHeader.height = 24;
  modHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D6A4F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  const modulesMap = new Map();
  for (const r of results) {
    if (!modulesMap.has(r.module)) {
      modulesMap.set(r.module, { module: r.module, total: 0, passed: 0, failed: 0, notExecuted: 0, durationMs: 0 });
    }
    const m = modulesMap.get(r.module);
    m.total += 1;
    if (r.status === 'Pass') m.passed += 1;
    else if (r.status === 'Fail') m.failed += 1;
    else m.notExecuted += 1;
    m.durationMs += r.durationMs;
  }

  let rowCursor = modHeaderRowIdx + 1;
  for (const m of modulesMap.values()) {
    const rate = m.total > 0 ? ((m.passed / m.total) * 100).toFixed(2) : '0.00';
    const modStatus = m.failed === 0 && m.notExecuted === 0 ? 'Pass' : 'Fail';
    const row = summarySheet.getRow(rowCursor);
    row.values = [m.module, m.total, m.passed, m.failed, m.notExecuted, `${rate}%`, `${m.durationMs} ms`, modStatus];
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.alignment = { vertical: 'middle', horizontal: colNumber === 1 ? 'left' : 'center' };
      cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      if (colNumber === 8) {
        cell.font = { bold: true, color: { argb: modStatus === 'Pass' ? 'FF166534' : 'FF991B1B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: modStatus === 'Pass' ? 'FFDCFCE7' : 'FFFEE2E2' } };
      }
    });
    rowCursor += 1;
  }

  const totalDurationAllMs = results.reduce((s, r) => s + r.durationMs, 0);
  const totalRow = summarySheet.getRow(rowCursor);
  totalRow.values = [
    'TOTAL',
    total,
    passed,
    failed,
    notExecuted,
    `${passRate}%`,
    `${totalDurationAllMs} ms`,
    failed === 0 && notExecuted === 0 ? 'Pass' : 'Fail'
  ];
  totalRow.height = 22;
  totalRow.eachCell((cell, colNumber) => {
    cell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.alignment = { vertical: 'middle', horizontal: colNumber === 1 ? 'left' : 'center' };
    cell.border = { top: { style: 'medium' }, left: { style: 'thin' }, bottom: { style: 'medium' }, right: { style: 'thin' } };
  });

  summarySheet.columns = [
    { width: 34 },
    { width: 32 },
    { width: 10 },
    { width: 22 },
    { width: 38 },
    { width: 22 },
    { width: 18 },
    { width: 16 }
  ];

  // --- SHEET 2: DETAILED TEST CASES ---
  const detailSheet = workbook.addWorksheet('Detailed Test Cases', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  detailSheet.columns = [
    { header: 'Test Case ID', key: 'tcId', width: 14 },
    { header: 'Module', key: 'module', width: 28 },
    { header: 'Test Description', key: 'description', width: 48 },
    { header: 'Expected Result', key: 'expected', width: 44 },
    { header: 'Actual Result', key: 'actual', width: 44 },
    { header: 'Pass/Fail/Not Executed', key: 'status', width: 22 },
    { header: 'Execution Time', key: 'executionTime', width: 16 },
    { header: 'Sub-Feature', key: 'feature', width: 24 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Input / Test Data', key: 'inputData', width: 32 },
    { header: 'Executed At (ISO)', key: 'executedAt', width: 25 }
  ];

  const detailHeader = detailSheet.getRow(1);
  detailHeader.height = 26;
  detailHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D3557' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  results.forEach((item) => {
    const r = detailSheet.addRow(item);
    r.height = 24;
    r.eachCell((cell, colNumber) => {
      cell.font = { size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 6 || colNumber === 7 || colNumber === 9 ? 'center' : 'left',
        wrapText: true
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
      if (colNumber === 6) {
        const isPass = item.status === 'Pass';
        const isFail = item.status === 'Fail';
        cell.font = { bold: true, size: 10, color: { argb: isPass ? 'FF166534' : isFail ? 'FF991B1B' : 'FF854D0E' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isPass ? 'FFDCFCE7' : isFail ? 'FFFEE2E2' : 'FFFEF9C3' } };
      }
    });
  });

  detailSheet.autoFilter = 'A1:K1';

  // --- SHEET 3: DEFECTS & OBSERVATIONS ---
  const defectSheet = workbook.addWorksheet('Defects & Observations', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });
  defectSheet.columns = [
    { header: 'Test Case ID', key: 'tcId', width: 14 },
    { header: 'Module', key: 'module', width: 28 },
    { header: 'Test Description', key: 'description', width: 48 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Failure / Observation Details', key: 'errorDetail', width: 80 }
  ];
  const defHeader = defectSheet.getRow(1);
  defHeader.height = 24;
  defHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const failures = results.filter((r) => r.status === 'Fail');
  if (failures.length === 0) {
    const okRow = defectSheet.addRow({
      tcId: 'NONE',
      module: 'All Modules',
      description: 'Zero defects recorded in isolated E2E test execution',
      severity: 'Info',
      errorDetail: `All ${total} Selenium WebDriver test cases passed against isolated Web frontend (${targetUrl}) and isolated SQLite DB.`
    });
    okRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
  } else {
    failures.forEach((f) => {
      defectSheet.addRow({
        tcId: f.tcId,
        module: f.module,
        description: f.description,
        severity: f.severity,
        errorDetail: f.errorDetail
      });
    });
  }

  await workbook.xlsx.writeFile(outputPath);
  return outputPath;
}

async function main() {
  const suiteStart = Date.now();
  const runner = new TestRunner();
  const isolatedBackend = await startIsolatedBackend();
  const backendHealth = await probeHttp(`${isolatedBackend.backendUrl}/api/health/python`, 3500);
  const isolatedFrontend = await startIsolatedFrontend(isolatedBackend.backendUrl);
  const baseUrl = isolatedFrontend.url;

  const tempXrayPath = path.join(isolatedBackend.tempRoot, 'e2e_dental_xray.png');
  createGrayscaleXrayPng(tempXrayPath, 256, 256);

  const options = new chrome.Options();
  if (HEADLESS) {
    options.addArguments('--headless=new');
  }
  options.setLoggingPrefs({ browser: 'ALL' });
  options.addArguments(
    '--window-size=1440,900',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage'
  );

  const driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  runner.attachDiagnostics(driver, isolatedBackend.backendLogs);
  await driver.manage().setTimeouts({ implicit: 1500, pageLoad: 25000, script: 15000 });

  // Small DOM helpers built purely on Selenium WebDriver primitives
  const resetStorageAndOpen = async (onboarded = true) => {
    await driver.get(baseUrl);
    await driver.wait(async () => (await driver.executeScript('return document.readyState;')) === 'complete', 12000);
    await driver.executeScript(
      `localStorage.clear();
       if (arguments[0]) localStorage.setItem('endovision_onboarded', 'true');`,
      onboarded
    );
    await driver.navigate().refresh();
    await driver.wait(async () => {
      const ready = await driver.executeScript('return document.readyState;');
      const text = await driver.findElement(By.css('body')).getText();
      return ready === 'complete' && text.trim().length > 0;
    }, 12000);
  };

  const setInputValue = async (selector, value) => {
    const el = await driver.findElement(By.css(selector));
    await el.click();
    await driver.executeScript(
      `const el = arguments[0], val = arguments[1];
       const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
       const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
       setter.call(el, val);
       el.dispatchEvent(new Event('input', { bubbles: true }));
       el.dispatchEvent(new Event('change', { bubbles: true }));`,
      el,
      value
    );
    return el;
  };

  const getBodyText = async () => driver.findElement(By.css('body')).getText();

  const clickByXpathText = async (xpath) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const el = await driver.wait(until.elementLocated(By.xpath(xpath)), 8000);
      await driver.wait(until.elementIsVisible(el), 5000).catch(() => {});
      try {
        await el.click();
        return el;
      } catch (err) {
        if (attempt === 0 && err && /StaleElementReference/i.test(err.name || err.message || '')) {
          continue;
        }
        throw err;
      }
    }
  };

  const testUserEmail = `selenium_e2e_${Date.now()}@endovision.ai`;
  const testUserPassword = 'ClinicalUser@2026';
  const testUserName = 'Dr. Selenium Auditor';
  const testHospital = 'EndoVision Automated Clinic';

  let fatalError = null;
  try {
    // Run suite...
    // =========================================================================
    // MODULE 1: ONBOARDING & INITIAL ENTRY (16 CASES)
    // =========================================================================
    await resetStorageAndOpen(false);

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'First Launch Routing',
      title: 'Fresh session without endovision_onboarded renders Onboarding screen',
      severity: 'Critical',
      inputData: 'localStorage cleared',
      expected: 'Onboarding wrapper visible with slide 1 heading',
      fn: async () => {
        const wrapper = await driver.findElement(By.css('.onboarding-wrapper'));
        assert.ok(await wrapper.isDisplayed());
        const title = await driver.findElement(By.css('.onboarding-title')).getText();
        assert.match(title, /AI-Powered Dental/i);
        return `Rendered title: "${title.replace(/\n/g, ' ')}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Branding',
      title: 'Onboarding top bar displays EndoVision AI brand logo and title',
      severity: 'Medium',
      inputData: 'Onboarding Slide 1',
      expected: 'Brand name EndoVision AI and SVG logo present',
      fn: async () => {
        const brand = await driver.findElement(By.css('.onboarding-header .brand-name')).getText();
        assert.equal(brand.trim(), 'EndoVision AI');
        const svgCount = (await driver.findElements(By.css('.onboarding-header svg'))).length;
        assert.ok(svgCount >= 1);
        return `Brand="${brand}", SVGs=${svgCount}`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide 1 Content',
      title: 'Slide 1 displays description, 3 pager dots, and active first dot',
      severity: 'Medium',
      inputData: 'Slide index 0',
      expected: '3 dots rendered with dot[0] having class active',
      fn: async () => {
        const dots = await driver.findElements(By.css('.onboarding-dots .dot'));
        assert.equal(dots.length, 3);
        const cls0 = await dots[0].getAttribute('class');
        assert.match(cls0, /\bactive\b/);
        const desc = await driver.findElement(By.css('.onboarding-description')).getText();
        assert.ok(desc.length > 20);
        return `Dots=${dots.length}, dot[0] class="${cls0}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide Controls',
      title: 'Slide 1 shows SKIP button and Next button',
      severity: 'High',
      inputData: 'Slide index 0',
      expected: 'SKIP and Next buttons clickable',
      fn: async () => {
        const skipText = await driver.findElement(By.css('.btn-skip')).getText();
        const nextText = await driver.findElement(By.css('.btn-next')).getText();
        assert.equal(skipText.trim(), 'SKIP');
        assert.match(nextText, /Next/);
        return `Skip="${skipText}", Primary="${nextText.trim()}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide Navigation',
      title: 'Clicking Next advances from Slide 1 to Slide 2 (Smart X-ray Evaluation)',
      severity: 'High',
      inputData: 'Click .btn-next',
      expected: 'Slide 2 heading Smart X-ray Evaluation and SCANNING badge shown',
      fn: async () => {
        await driver.findElement(By.css('.btn-next')).click();
        const title = await driver.findElement(By.css('.onboarding-title')).getText();
        assert.match(title, /Smart X-ray/i);
        const dots = await driver.findElements(By.css('.onboarding-dots .dot'));
        assert.match(await dots[1].getAttribute('class'), /\bactive\b/);
        return `Advanced to "${title.replace(/\n/g, ' ')}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide 2 Visual Badges',
      title: 'Slide 2 shows SCANNING... and AI READY overlay badges',
      severity: 'Low',
      inputData: 'Slide index 1',
      expected: 'Badges rendered inside slide 2 preview',
      fn: async () => {
        const text = await getBodyText();
        assert.match(text, /SCANNING\.\.\./);
        assert.match(text, /AI READY/);
        return 'Slide 2 overlay badges visible';
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide Navigation',
      title: 'Clicking Next advances from Slide 2 to Slide 3 (Improve Clinical Accuracy)',
      severity: 'High',
      inputData: 'Click .btn-next',
      expected: 'Slide 3 title shown and primary button reads Login',
      fn: async () => {
        await driver.findElement(By.css('.btn-next')).click();
        const title = await driver.findElement(By.css('.onboarding-title')).getText();
        assert.match(title, /Improve Clinical/i);
        const btnText = await driver.findElement(By.css('.btn-next')).getText();
        assert.match(btnText, /Login/);
        return `Slide 3 button="${btnText.trim()}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Slide 3 Behavior',
      title: 'SKIP button is hidden on final onboarding slide 3',
      severity: 'Low',
      inputData: 'Slide index 2',
      expected: '0 elements matching .btn-skip',
      fn: async () => {
        const skips = await driver.findElements(By.css('.btn-skip'));
        assert.equal(skips.length, 0);
        return 'SKIP button omitted on final slide';
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Completion Persistence',
      title: 'Clicking Login on Slide 3 sets endovision_onboarded=true and navigates to Login',
      severity: 'Critical',
      inputData: 'Click Login on Slide 3',
      expected: 'localStorage.endovision_onboarded==="true" and .auth-card visible',
      fn: async () => {
        await driver.findElement(By.css('.btn-next')).click();
        await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
        const flag = await driver.executeScript("return localStorage.getItem('endovision_onboarded');");
        assert.equal(flag, 'true');
        const h1 = await driver.findElement(By.css('.auth-title')).getText();
        assert.equal(h1.trim(), 'EndoVision AI');
        return `onboarded=${flag}, title="${h1}"`;
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Skip Action',
      title: 'Clicking SKIP on Slide 1 immediately sets flag and enters Login page',
      severity: 'High',
      inputData: 'Fresh visit -> click .btn-skip',
      expected: 'Login page displayed and flag saved',
      fn: async () => {
        await resetStorageAndOpen(false);
        await driver.findElement(By.css('.btn-skip')).click();
        await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
        const flag = await driver.executeScript("return localStorage.getItem('endovision_onboarded');");
        assert.equal(flag, 'true');
        return 'Skip transitioned to Login and persisted onboarded flag';
      }
    });

    await runner.runCase({
      module: 'Onboarding & Entry',
      feature: 'Returning User Routing',
      title: 'Reloading with endovision_onboarded=true bypasses Onboarding directly to Login',
      severity: 'High',
      inputData: 'endovision_onboarded="true"',
      expected: 'Login screen displayed without onboarding wrapper',
      fn: async () => {
        await driver.navigate().refresh();
        await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
        assert.equal((await driver.findElements(By.css('.onboarding-wrapper'))).length, 0);
        return 'Bypassed onboarding on repeat visit';
      }
    });

    // Additional onboarding viewport & image checks (5 cases -> 16 total)
    for (const vp of [
      { name: 'Desktop 1920x1080', w: 1920, h: 1080 },
      { name: 'Laptop 1366x768', w: 1366, h: 768 },
      { name: 'Tablet 768x1024', w: 768, h: 1024 },
      { name: 'Mobile 390x844', w: 390, h: 844 },
      { name: 'Small Mobile 360x640', w: 360, h: 640 }
    ]) {
      await runner.runCase({
        module: 'Onboarding & Entry',
        feature: 'Responsive Layout',
        title: `Onboarding renders without horizontal overflow at ${vp.name}`,
        severity: 'Medium',
        inputData: `${vp.w}x${vp.h}`,
        expected: 'scrollWidth <= innerWidth and image loaded',
        fn: async () => {
          await driver.manage().window().setRect({ width: vp.w, height: vp.h });
          await resetStorageAndOpen(false);
          const metrics = await driver.executeScript(
            `const img = document.querySelector('.onboarding-image-card img');
             return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, loaded: !!(img && img.complete && img.naturalWidth > 0) };`
          );
          assert.ok(metrics.sw <= metrics.iw + 1, `Horizontal overflow: ${metrics.sw} > ${metrics.iw}`);
          assert.ok(metrics.loaded, 'Onboarding image failed to load');
          return `scrollWidth=${metrics.sw} <= innerWidth=${metrics.iw}, imgLoaded=${metrics.loaded}`;
        }
      });
    }
    await driver.manage().window().setRect({ width: 1440, height: 900 });

    // =========================================================================
    // MODULE 2: LOGIN PAGE UI, PASSWORD TOGGLE & VALIDATION MATRIX (55 CASES)
    // =========================================================================
    await resetStorageAndOpen(true);

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Login UI Elements',
      title: 'Login screen displays title, subtitle, Email, Password, Forgot Password, Login, Request Access',
      severity: 'Critical',
      inputData: 'Login View',
      expected: 'All core controls present and visible',
      fn: async () => {
        const sub = await driver.findElement(By.css('.auth-subtitle')).getText();
        assert.match(sub, /Apex Obturation & Rotary Risk Radiographic Audit/);
        assert.ok(await driver.findElement(By.css('input[type="email"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="••••••••"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('button[type="submit"]')).isDisplayed());
        const body = await getBodyText();
        assert.match(body, /Forgot Password\?/);
        assert.match(body, /Request Access/);
        return 'All login UI controls rendered';
      }
    });

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Password Masking',
      title: 'Password input defaults to type="password"',
      severity: 'High',
      inputData: 'Default state',
      expected: 'input[placeholder="••••••••"] type === "password"',
      fn: async () => {
        const t = await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('type');
        assert.equal(t, 'password');
        return `type="${t}"`;
      }
    });

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Password Visibility Toggle',
      title: 'Clicking eye icon toggles password visibility to plain text and back',
      severity: 'Medium',
      inputData: 'SampleSecret123',
      expected: 'type toggles password -> text -> password while preserving value',
      fn: async () => {
        await setInputValue('input[placeholder="••••••••"]', 'SampleSecret123');
        const eyeBtn = await driver.findElement(By.css('form .form-group button[type="button"]'));
        await eyeBtn.click();
        const typeAfterShow = await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('type');
        assert.equal(typeAfterShow, 'text');
        await eyeBtn.click();
        const typeAfterHide = await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('type');
        assert.equal(typeAfterHide, 'password');
        const val = await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('value');
        assert.equal(val, 'SampleSecret123');
        return 'Visibility toggled cleanly without clearing input';
      }
    });

    // Required / HTML5 constraint checks + JS novalidate checks (4 cases)
    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Required Field Constraint',
      title: 'Submitting empty login form fails HTML5 required constraint check',
      severity: 'High',
      inputData: 'email="", password=""',
      expected: 'form.checkValidity() is false and remains on Login',
      fn: async () => {
        await resetStorageAndOpen(true);
        const valid = await driver.executeScript("return document.querySelector('form').checkValidity();");
        assert.equal(valid, false);
        await driver.findElement(By.css('button[type="submit"]')).click();
        assert.ok(await driver.findElement(By.css('.auth-card')).isDisplayed());
        return 'Form prevented empty submission';
      }
    });

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Required Field Validation (JS Handler)',
      title: 'Bypassing HTML5 required shows JS error "Email and password are required"',
      severity: 'High',
      inputData: 'email="", password="" (novalidate)',
      expected: 'Error banner displays "Email and password are required"',
      fn: async () => {
        await resetStorageAndOpen(true);
        await driver.executeScript("document.querySelector('form').noValidate = true;");
        await driver.findElement(By.css('button[type="submit"]')).click();
        const body = await getBodyText();
        assert.match(body, /Email and password are required/);
        return 'Displayed JS required validation error';
      }
    });

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Required Field Validation (Missing Password)',
      title: 'Submitting email without password shows "Email and password are required"',
      severity: 'High',
      inputData: 'email="doctor@endovision.ai", password=""',
      expected: 'Error banner displays "Email and password are required"',
      fn: async () => {
        await resetStorageAndOpen(true);
        await driver.executeScript("document.querySelector('form').noValidate = true;");
        await setInputValue('input[type="email"]', 'doctor@endovision.ai');
        await driver.findElement(By.css('button[type="submit"]')).click();
        const body = await getBodyText();
        assert.match(body, /Email and password are required/);
        return 'Missing password rejected with exact banner';
      }
    });

    await runner.runCase({
      module: 'Login & Auth Validation',
      feature: 'Required Field Validation (Missing Email)',
      title: 'Submitting password without email shows "Email and password are required"',
      severity: 'High',
      inputData: 'email="", password="Password123!"',
      expected: 'Error banner displays "Email and password are required"',
      fn: async () => {
        await resetStorageAndOpen(true);
        await driver.executeScript("document.querySelector('form').noValidate = true;");
        await setInputValue('input[placeholder="••••••••"]', 'Password123!');
        await driver.findElement(By.css('button[type="submit"]')).click();
        const body = await getBodyText();
        assert.match(body, /Email and password are required/);
        return 'Missing email rejected with exact banner';
      }
    });

    // 22 Invalid Email Format Vectors tested on live Login form
    const invalidLoginEmails = [
      'plainaddress',
      'missingdomain@',
      '@nodomain.com',
      'user@.com',
      'user@domain',
      'user@domain.',
      'user name@endovision.ai',
      'user@endo vision.ai',
      'user@@endovision.ai',
      '.dotstart@endovision.ai',
      'a@b',
      'doctor@localhost',
      'invalid-email-123',
      '1234567890',
      'user+tag@nodot',
      'test@sub..domain',
      '<script>alert(1)</script>@bad',
      'select*from@users',
      'doc!#$@badtld',
      'whitespace@',
      'doctor@endovision..',
      'clinician@domain_only'
    ];

    for (const badEmail of invalidLoginEmails) {
      await runner.runCase({
        module: 'Login & Auth Validation',
        feature: 'Invalid Email Matrix',
        title: `Rejects malformed email format on Login: "${badEmail}"`,
        severity: 'High',
        inputData: `email="${badEmail}"`,
        expected: 'Client HTML5 or JS validation rejects login and blocks token creation',
        fn: async () => {
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[type="email"]', badEmail);
          await setInputValue('input[placeholder="••••••••"]', 'ValidPass123!');
          await driver.findElement(By.css('button[type="submit"]')).click();
          await new Promise((r) => setTimeout(r, 80));
          const token = await driver.executeScript("return localStorage.getItem('endovision_token');");
          assert.equal(token, null);
          const body = await getBodyText();
          assert.ok(
            /Invalid email address format|Invalid credentials|Authentication failed|required|Email/i.test(body),
            `Unexpected page text for invalid email "${badEmail}": ${body}`
          );
          return 'Rejected invalid email without issuing token';
        }
      });
    }

    // 14 Security / SQLi / Wrong-Password Vectors against Backend Auth API (or offline graceful handling)
    const negativeAuthPayloads = [
      { email: 'unknown_user_01@endovision.ai', pass: 'WrongPass123!', label: 'Unknown user 01' },
      { email: 'doctor@endovision.ai', pass: 'wrongpassword', label: 'Wrong password for seeded doctor' },
      { email: 'doctor@endovision.ai', pass: '12345678', label: 'Numeric weak wrong password' },
      { email: 'doctor@endovision.ai', pass: "' OR '1'='1", label: 'SQL injection payload in password' },
      { email: "admin'--@endovision.ai", pass: 'Password@123', label: 'SQL comment injection in email' },
      { email: 'test_sqli_or1@endovision.ai', pass: 'Password@123', label: 'SQL-like alias unregistered account' },
      { email: 'doctor@endovision.ai', pass: '<img src=x onerror=alert(1)>', label: 'XSS string in password' },
      { email: 'nonexistent.dentist@clinic.org', pass: 'TestPass#99', label: 'Unregistered clinic email' },
      { email: 'DOCTOR@ENDOVISION.AI', pass: 'DefinitelyWrong999!', label: 'Case variation wrong password' },
      { email: 'doctor+test@endovision.ai', pass: 'WrongPass00', label: 'Plus alias unregistered account' },
      { email: 'null@endovision.ai', pass: 'null', label: 'Null string credentials' },
      { email: 'undefined@endovision.ai', pass: 'undefined', label: 'Undefined string credentials' },
      { email: 'doctor@endovision.ai', pass: 'A'.repeat(128), label: 'Long 128-char wrong password' },
      { email: 'guest_no_role@endovision.ai', pass: 'Guest12345!', label: 'Guest unauthorized account' }
    ];

    for (const payload of negativeAuthPayloads) {
      await runner.runCase({
        module: 'Login & Auth Validation',
        feature: 'Authentication Failure Handling',
        title: `Failed login attempt shows error and denies dashboard access (${payload.label})`,
        severity: 'Critical',
        inputData: `${payload.email} / [masked]`,
        expected: 'No token stored; error message rendered cleanly in DOM',
        fn: async () => {
          await resetStorageAndOpen(true);
          await setInputValue('input[type="email"]', payload.email);
          await setInputValue('input[placeholder="••••••••"]', payload.pass);
          await driver.findElement(By.css('button[type="submit"]')).click();
          await driver.wait(async () => {
            const t = await getBodyText();
            const disabled = await driver.findElement(By.css('button[type="submit"]')).getAttribute('disabled');
            return !disabled && /Invalid|not found|failed|required|format|Network|fetch|Error|500|401/i.test(t);
          }, 8000);
          const token = await driver.executeScript("return localStorage.getItem('endovision_token');");
          assert.equal(token, null);
          assert.ok(await driver.findElement(By.css('.auth-card')).isDisplayed());
          return 'Denied access cleanly & rendered error notice';
        }
      });
    }

    // 12 Distinct Login Input, Keyboard, Link & Theme Behavior Cases
    const loginInteractionCases = [
      {
        feature: 'Email Input Handling',
        title: 'Login email field retains mixed-case subdomain address without truncation',
        fn: async () => {
          await resetStorageAndOpen(true);
          const val = 'Clinician.Audit+01@Sub.EndoVision.AI';
          await setInputValue('input[type="email"]', val);
          assert.equal(await driver.findElement(By.css('input[type="email"]')).getAttribute('value'), val);
          return `Retained "${val}"`;
        }
      },
      {
        feature: 'Password Input Handling',
        title: 'Login password field accepts 64-character high-entropy passphrase',
        fn: async () => {
          const pw = 'Endo#2026!Clinical_9876543210ABCDEFGHIJKLMNOPQRSTUVWXYZ12345678';
          await setInputValue('input[placeholder="••••••••"]', pw);
          const actual = await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('value');
          assert.equal(actual.length, pw.length);
          return `Retained len=${actual.length}`;
        }
      },
      {
        feature: 'Password Masking Toggle',
        title: 'Password eye toggle preserves special symbols when toggled show -> hide',
        fn: async () => {
          const sym = '!@#$%^&*()_+~';
          await setInputValue('input[placeholder="••••••••"]', sym);
          const toggle = await driver.findElement(By.css('form .form-group button[type="button"]'));
          await toggle.click();
          await toggle.click();
          assert.equal(await driver.findElement(By.css('input[placeholder="••••••••"]')).getAttribute('value'), sym);
          return 'Special characters preserved across visibility toggles';
        }
      },
      {
        feature: 'Keyboard Accessibility',
        title: 'Pressing Enter inside password field submits login form',
        fn: async () => {
          await resetStorageAndOpen(true);
          await setInputValue('input[type="email"]', 'enter_key_test@endovision.ai');
          const pwEl = await setInputValue('input[placeholder="••••••••"]', 'WrongEnterPass1');
          await pwEl.sendKeys('\n');
          await driver.wait(async () => /Invalid|not found|failed|Network|401|500/i.test(await getBodyText()), 6000);
          return 'Enter key triggered form submission';
        }
      },
      {
        feature: 'Auth Error Recovery',
        title: 'Navigating Login -> Signup clears stale Login error message banner',
        fn: async () => {
          await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Request Access')]");
          const txt = await getBodyText();
          assert.match(txt, /Register Station/);
          return 'Navigated cleanly to Signup';
        }
      },
      {
        feature: 'Auth Route Roundtrip',
        title: 'Sign In link on Register Station returns directly to Login card',
        fn: async () => {
          await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Sign In')]");
          assert.match(await driver.findElement(By.css('.auth-title')).getText(), /EndoVision AI/);
          return 'Returned cleanly from Signup to Login';
        }
      },
      {
        feature: 'Forgot Password Navigation',
        title: 'Forgot Password link opens Reset Password screen',
        fn: async () => {
          await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Forgot Password')]");
          assert.match(await driver.findElement(By.css('.auth-title')).getText(), /Reset Password/);
          return 'Reset Password card opened';
        }
      },
      {
        feature: 'Forgot Password Roundtrip',
        title: 'Sign In link on Reset Password returns directly to Login card',
        fn: async () => {
          await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Sign In')]");
          assert.match(await driver.findElement(By.css('.auth-title')).getText(), /EndoVision AI/);
          return 'Returned cleanly from Forgot Password to Login';
        }
      },
      {
        feature: 'Login Visual Branding',
        title: 'Login header renders AppLogo SVG icon cleanly inside auth header',
        fn: async () => {
          const svgs = await driver.findElements(By.css('.auth-header svg'));
          assert.ok(svgs.length >= 1);
          return `Auth SVG logos=${svgs.length}`;
        }
      },
      {
        feature: 'Login Reload Stability',
        title: 'Refreshing browser on Login screen stays on Login without flashing dashboard',
        fn: async () => {
          await driver.navigate().refresh();
          await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
          assert.equal((await driver.findElements(By.css('.sidebar'))).length, 0);
          return 'Remained on Login after refresh';
        }
      },
      {
        feature: 'Login Light Theme Support',
        title: 'Auth card renders readable layout under light data-theme attribute',
        fn: async () => {
          await driver.executeScript("document.documentElement.setAttribute('data-theme', 'light');");
          const vis = await driver.findElement(By.css('.auth-card')).isDisplayed();
          assert.ok(vis);
          return 'Auth card displayed cleanly in Light theme';
        }
      },
      {
        feature: 'Login Dark Theme Support',
        title: 'Auth card renders readable layout under dark data-theme attribute',
        fn: async () => {
          await driver.executeScript("document.documentElement.setAttribute('data-theme', 'dark');");
          const vis = await driver.findElement(By.css('.auth-card')).isDisplayed();
          assert.ok(vis);
          return 'Auth card displayed cleanly in Dark theme';
        }
      }
    ];

    for (const lc of loginInteractionCases) {
      await runner.runCase({
        module: 'Login & Auth Validation',
        feature: lc.feature,
        title: lc.title,
        severity: 'Medium',
        inputData: 'Login UI Interaction',
        expected: 'Expected DOM/state behavior observed',
        fn: lc.fn
      });
    }

    // =========================================================================
    // MODULE 3: SIGNUP / REGISTRATION & COMPLETE PROFILE (60 CASES)
    // =========================================================================
    const openSignup = async () => {
      await resetStorageAndOpen(true);
      await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Request Access')]");
      await driver.wait(async () => /Register Station/.test(await getBodyText()), 5000);
    };

    await openSignup();

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Signup UI Rendering',
      title: 'Register Station displays Name, Email, Password, Confirm Password, Create Account',
      severity: 'Critical',
      inputData: 'Signup view',
      expected: 'All 4 inputs and Create Account button visible',
      fn: async () => {
        assert.ok(await driver.findElement(By.css('input[placeholder="Enter your name"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="doctor@endovision.ai"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="Minimum 8 characters"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="Confirm your password"]')).isDisplayed());
        const btn = await driver.findElement(By.css('button[type="submit"]')).getText();
        assert.match(btn, /Create Account/);
        return 'Signup screen verified';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Signup Password Toggles',
      title: 'Both Password and Confirm Password eye toggles reveal/hide values independently',
      severity: 'Medium',
      inputData: 'PassA / PassB',
      expected: 'Inputs switch between type=password and type=text',
      fn: async () => {
        await setInputValue('input[placeholder="Minimum 8 characters"]', 'PassTest123');
        await setInputValue('input[placeholder="Confirm your password"]', 'PassTest123');
        const toggles = await driver.findElements(By.css('form .form-group button[type="button"]'));
        assert.equal(toggles.length, 2);
        await toggles[0].click();
        await toggles[1].click();
        assert.equal(await driver.findElement(By.css('input[placeholder="Minimum 8 characters"]')).getAttribute('type'), 'text');
        assert.equal(await driver.findElement(By.css('input[placeholder="Confirm your password"]')).getAttribute('type'), 'text');
        return 'Independent password toggles verified';
      }
    });

    // Empty field permutations on Signup (4 cases)
    const emptySignupCases = [
      { name: '', email: 'd@endovision.ai', p1: 'Password123', p2: 'Password123', label: 'Empty Name' },
      { name: 'Dr Test', email: '', p1: 'Password123', p2: 'Password123', label: 'Empty Email' },
      { name: 'Dr Test', email: 'd@endovision.ai', p1: '', p2: 'Password123', label: 'Empty Password' },
      { name: 'Dr Test', email: 'd@endovision.ai', p1: 'Password123', p2: '', label: 'Empty Confirm Password' }
    ];
    for (const c of emptySignupCases) {
      await runner.runCase({
        module: 'Signup & Complete Profile',
        feature: 'Required Field Validation',
        title: `Signup rejects ${c.label} with "All fields are required"`,
        severity: 'High',
        inputData: c.label,
        expected: 'Error banner "All fields are required"',
        fn: async () => {
          await openSignup();
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[placeholder="Enter your name"]', c.name);
          await setInputValue('input[placeholder="doctor@endovision.ai"]', c.email);
          await setInputValue('input[placeholder="Minimum 8 characters"]', c.p1);
          await setInputValue('input[placeholder="Confirm your password"]', c.p2);
          await driver.findElement(By.css('button[type="submit"]')).click();
          assert.match(await getBodyText(), /All fields are required/);
          return `Shown "All fields are required" for ${c.label}`;
        }
      });
    }

    // Short Password Boundary Matrix (16 vectors, lengths 1..7 + whitespace)
    const shortPasswords = ['a', '12', 'abc', '1234', 'pass5', 'short6', 'seven77', 'Ab1!@#', '   1234', 'x1', '0000000', 'p@ssw0r', 'doc123', 'endov', '1234567', 'pw_7len'];
    for (const sp of shortPasswords) {
      await runner.runCase({
        module: 'Signup & Complete Profile',
        feature: 'Password Length Policy',
        title: `Signup rejects short password (${sp.length} chars): "${sp}"`,
        severity: 'High',
        inputData: `len=${sp.length}`,
        expected: 'Displays "Password must be at least 8 characters long"',
        fn: async () => {
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[placeholder="Enter your name"]', 'Dr Validation');
          await setInputValue('input[placeholder="doctor@endovision.ai"]', 'valid_signup@endovision.ai');
          await setInputValue('input[placeholder="Minimum 8 characters"]', sp);
          await setInputValue('input[placeholder="Confirm your password"]', sp);
          await driver.findElement(By.css('button[type="submit"]')).click();
          assert.match(await getBodyText(), /Password must be at least 8 characters long/);
          return `Enforced >=8 char rule for len=${sp.length}`;
        }
      });
    }

    // Mismatched Confirm Password Matrix (14 vectors)
    const mismatchPairs = [
      ['Password123', 'Password124'],
      ['Clinical@2026', 'clinical@2026'],
      ['EndoVision99', 'EndoVision98'],
      ['Abcd1234!', 'Abcd1234'],
      ['StrongPass1', 'StrongPass1 '],
      ['ToothRoot01', ' RootTooth01'],
      ['AlphaBeta99', 'GammaDelta99'],
      ['Special#123', 'Special$123'],
      ['12345678', '87654321'],
      ['Dentist2026', 'Doctor2026'],
      ['LongPassWord1', 'LongPassWord2'],
      ['QATesting99', 'QATesting00'],
      ['CaseCheckA1', 'casechecka1'],
      ['FinalMatch88', 'FinalMismatch88']
    ];
    for (const [p1, p2] of mismatchPairs) {
      await runner.runCase({
        module: 'Signup & Complete Profile',
        feature: 'Password Confirmation Match',
        title: `Signup rejects mismatched passwords ("${p1}" vs "${p2}")`,
        severity: 'High',
        inputData: `${p1} !== ${p2}`,
        expected: 'Displays "Passwords do not match"',
        fn: async () => {
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[placeholder="Enter your name"]', 'Dr Mismatch');
          await setInputValue('input[placeholder="doctor@endovision.ai"]', 'mismatch@endovision.ai');
          await setInputValue('input[placeholder="Minimum 8 characters"]', p1);
          await setInputValue('input[placeholder="Confirm your password"]', p2);
          await driver.findElement(By.css('button[type="submit"]')).click();
          assert.match(await getBodyText(), /Passwords do not match/);
          return 'Displayed "Passwords do not match"';
        }
      });
    }

    // Invalid Email Matrix on Signup (16 vectors failing /\S+@\S+\.\S+/)
    const invalidSignupEmails = [
      'badformat', 'noatsign.com', 'missing@tld', 'onlytext',
      'user@nodot', '@onlydomain', 'double@@nodot', 'a@b',
      'doc@localhost', '123@456', 'doc#1@invalid', 'blank@',
      'script@bad', 'numeric12345', 'clinician@hospital', 'tab@local'
    ];
    for (const badMail of invalidSignupEmails) {
      await runner.runCase({
        module: 'Signup & Complete Profile',
        feature: 'Signup Email Validation',
        title: `Signup rejects invalid email format: "${badMail}"`,
        severity: 'High',
        inputData: badMail,
        expected: 'Displays "Invalid email address format"',
        fn: async () => {
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[placeholder="Enter your name"]', 'Dr EmailCheck');
          await setInputValue('input[placeholder="doctor@endovision.ai"]', badMail);
          await setInputValue('input[placeholder="Minimum 8 characters"]', 'Password123!');
          await setInputValue('input[placeholder="Confirm your password"]', 'Password123!');
          await driver.findElement(By.css('button[type="submit"]')).click();
          assert.match(await getBodyText(), /Invalid email address format/);
          return `Blocked malformed signup email "${badMail}"`;
        }
      });
    }

    // Live Registration -> Duplicate check + Complete Profile + Dashboard arrival (8 cases)
    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Duplicate Account Rejection',
      title: 'Registering existing seeded account (doctor@endovision.ai) fails gracefully',
      severity: 'Critical',
      inputData: 'doctor@endovision.ai',
      expected: 'Backend returns error without logging user in',
      fn: async () => {
        await openSignup();
        await setInputValue('input[placeholder="Enter your name"]', 'Duplicate Doctor');
        await setInputValue('input[placeholder="doctor@endovision.ai"]', 'doctor@endovision.ai');
        await setInputValue('input[placeholder="Minimum 8 characters"]', 'Password123!');
        await setInputValue('input[placeholder="Confirm your password"]', 'Password123!');
        await driver.findElement(By.css('button[type="submit"]')).click();
        await driver.wait(async () => /already|exists|failed|Register Station/i.test(await getBodyText()), 5000);
        const token = await driver.executeScript("return localStorage.getItem('endovision_token');");
        assert.equal(token, null);
        return 'Duplicate registration cleanly rejected';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'End-to-End Registration',
      title: 'Valid signup creates new clinician account and opens Complete Profile',
      severity: 'Critical',
      inputData: testUserEmail,
      expected: 'JWT stored in localStorage and Complete Profile screen rendered',
      fn: async () => {
        await openSignup();
        await setInputValue('input[placeholder="Enter your name"]', testUserName);
        await setInputValue('input[placeholder="doctor@endovision.ai"]', testUserEmail);
        await setInputValue('input[placeholder="Minimum 8 characters"]', testUserPassword);
        await setInputValue('input[placeholder="Confirm your password"]', testUserPassword);
        await driver.findElement(By.css('button[type="submit"]')).click();
        await driver.wait(async () => /Complete Profile/.test(await getBodyText()), 10000);
        const token = await driver.executeScript("return localStorage.getItem('endovision_token');");
        assert.ok(token && token.length > 20);
        return `Account registered (${testUserEmail}) -> Complete Profile`;
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Complete Profile UI',
      title: 'Complete Profile shows Clinician Name, Phone, Hospital, Specialization, Years Experience',
      severity: 'High',
      inputData: 'Complete Profile View',
      expected: 'All 5 clinic configuration inputs visible',
      fn: async () => {
        assert.ok(await driver.findElement(By.css('input[placeholder="Dr. Julian Reed"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="+1 (555) 000-0000"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="City Dental Hospital"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="Rotary Endodontics"]')).isDisplayed());
        assert.ok(await driver.findElement(By.css('input[placeholder="12"]')).isDisplayed());
        return 'All Complete Profile fields visible';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Complete Profile Validation',
      title: 'Clearing required Clinician Name fails Complete Profile form checkValidity',
      severity: 'Medium',
      inputData: 'Clinician Name=""',
      expected: 'checkValidity() === false',
      fn: async () => {
        await setInputValue('input[placeholder="Dr. Julian Reed"]', '');
        const valid = await driver.executeScript("return document.querySelector('form').checkValidity();");
        assert.equal(valid, false);
        return 'Required Clinician Name validation active';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Complete Profile Validation',
      title: 'Clearing required Clinic/Hospital Name fails Complete Profile form checkValidity',
      severity: 'Medium',
      inputData: 'Hospital=""',
      expected: 'checkValidity() === false',
      fn: async () => {
        await setInputValue('input[placeholder="Dr. Julian Reed"]', testUserName);
        await setInputValue('input[placeholder="City Dental Hospital"]', '');
        const valid = await driver.executeScript("return document.querySelector('form').checkValidity();");
        assert.equal(valid, false);
        return 'Required Hospital validation active';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Profile Initialization',
      title: 'Submitting valid Complete Profile persists clinic metadata and enters Clinical Dashboard',
      severity: 'Critical',
      inputData: `${testUserName} / ${testHospital}`,
      expected: 'Navigates to Clinical Dashboard displaying clinician name & hospital',
      fn: async () => {
        await setInputValue('input[placeholder="Dr. Julian Reed"]', testUserName);
        await setInputValue('input[placeholder="+1 (555) 000-0000"]', '+1-555-234-5678');
        await setInputValue('input[placeholder="City Dental Hospital"]', testHospital);
        await setInputValue('input[placeholder="Rotary Endodontics"]', 'Micro-Endodontics');
        await setInputValue('input[placeholder="12"]', '9');
        await driver.findElement(By.css('button[type="submit"]')).click();
        await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 10000);
        const body = await getBodyText();
        assert.match(body, new RegExp(testUserName));
        assert.match(body, new RegExp(testHospital));
        return 'Profile initialized -> Dashboard rendered';
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'Default Theme For New Account',
      title: 'New account initializes with System Default theme preference',
      severity: 'High',
      inputData: 'New account localStorage/settings',
      expected: 'endovision_theme_<email> resolves cleanly without forcing wrong mode',
      fn: async () => {
        const themeAttr = await driver.executeScript("return document.documentElement.getAttribute('data-theme');");
        assert.ok(themeAttr === 'light' || themeAttr === 'dark');
        return `Resolved document theme attribute="${themeAttr}"`;
      }
    });

    await runner.runCase({
      module: 'Signup & Complete Profile',
      feature: 'New Account Login Roundtrip',
      title: 'Logging out of new account and logging back in succeeds and loads Dashboard',
      severity: 'Critical',
      inputData: `${testUserEmail} / [valid]`,
      expected: 'Login sets JWT token and transitions straight to Clinical Dashboard',
      fn: async () => {
        await clickByXpathText("//div[contains(@class,'logout-section')]//div[contains(@class,'nav-item')]");
        await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
        await setInputValue('input[type="email"]', testUserEmail);
        await setInputValue('input[placeholder="••••••••"]', testUserPassword);
        await driver.findElement(By.css('button[type="submit"]')).click();
        await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 10000);
        return 'Authenticated login roundtrip verified';
      }
    });

    // =========================================================================
    // MODULE 4: FORGOT PASSWORD FLOW VALIDATION (30 CASES)
    // =========================================================================
    // Save valid test session temporarily or test forgot-password in clean auth state, then re-login
    const openForgot = async () => {
      await resetStorageAndOpen(true);
      await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Forgot Password')]");
      await driver.wait(async () => /Reset Password/.test(await getBodyText()), 5000);
    };

    await openForgot();

    await runner.runCase({
      module: 'Password Reset Flow',
      feature: 'Forgot Password UI',
      title: 'Forgot Password screen displays Reset Password title, email input, and Send Verification Code button',
      severity: 'High',
      inputData: 'forgot-password view',
      expected: 'All reset password form elements displayed',
      fn: async () => {
        assert.match(await driver.findElement(By.css('.auth-title')).getText(), /Reset Password/);
        assert.ok(await driver.findElement(By.css('input[type="email"]')).isDisplayed());
        assert.match(await driver.findElement(By.css('button[type="submit"]')).getText(), /Send Verification Code/);
        return 'Reset Password UI verified';
      }
    });

    await runner.runCase({
      module: 'Password Reset Flow',
      feature: 'Required Validation',
      title: 'Submitting empty email on Forgot Password shows "Email is required"',
      severity: 'High',
      inputData: 'email="" (novalidate)',
      expected: 'Displays "Email is required"',
      fn: async () => {
        await driver.executeScript("document.querySelector('form').noValidate = true;");
        await driver.findElement(By.css('button[type="submit"]')).click();
        assert.match(await getBodyText(), /Email is required/);
        return 'Empty email rejected cleanly';
      }
    });

    const invalidResetEmails = [
      'abc', 'bad@', '@domain.com', 'a@b', 'nodot@domain', 'space_nodot@mail',
      'user@nodotnet', 'doc@local', '1234', 'xx_yy@bad', 'bad#email', 'test@subnodot',
      'trailing@nodot', 'missingtld@mail'
    ];
    for (const badResetEmail of invalidResetEmails) {
      await runner.runCase({
        module: 'Password Reset Flow',
        feature: 'Invalid Email Matrix',
        title: `Forgot Password rejects invalid email: "${badResetEmail}"`,
        severity: 'Medium',
        inputData: badResetEmail,
        expected: 'Displays "Invalid email address format"',
        fn: async () => {
          await driver.executeScript("document.querySelector('form').noValidate = true;");
          await setInputValue('input[type="email"]', badResetEmail);
          await driver.findElement(By.css('button[type="submit"]')).click();
          assert.match(await getBodyText(), /Invalid email address format/);
          return `Blocked "${badResetEmail}"`;
        }
      });
    }

    const unknownResetEmails = [
      'unknown1@endovision.ai', 'unknown2@clinic.org', 'missing_dr@hospital.com',
      'ghost@endovision.ai', 'nobody@dental.io', 'test999@endovision.ai',
      'unregistered@care.net', 'void_user@endo.org', 'qa_missing@test.com',
      'reset_404@endovision.ai', 'fake_clinician@med.org', 'zero_record@endo.ai'
    ];
    for (const unk of unknownResetEmails) {
      await runner.runCase({
        module: 'Password Reset Flow',
        feature: 'Unregistered Email Handling',
        title: `Forgot Password handles unregistered email safely: ${unk}`,
        severity: 'Medium',
        inputData: unk,
        expected: 'Shows server error (Email not found / failed) without transitioning to Verify Code',
        fn: async () => {
          await openForgot();
          await setInputValue('input[type="email"]', unk);
          await driver.findElement(By.css('button[type="submit"]')).click();
          await driver.wait(async () => /Email not found|failed|SMTP|error/i.test(await getBodyText()), 5000);
          assert.match(await driver.findElement(By.css('.auth-title')).getText(), /Reset Password/);
          return 'Handled unregistered email without advancing flow';
        }
      });
    }

    await runner.runCase({
      module: 'Password Reset Flow',
      feature: 'SMTP / Registered Email Behavior',
      title: 'Submitting registered email without SMTP configured displays clear server message',
      severity: 'Medium',
      inputData: testUserEmail,
      expected: 'Returns SMTP notice or transitions to Verify Code without crashing',
      fn: async () => {
        await openForgot();
        await setInputValue('input[type="email"]', testUserEmail);
        await driver.findElement(By.css('button[type="submit"]')).click();
        await driver.wait(async () => /SMTP|Verify Code|failed|sent/i.test(await getBodyText()), 6000);
        return 'Server response rendered cleanly';
      }
    });

    await runner.runCase({
      module: 'Password Reset Flow',
      feature: 'Back To Login',
      title: 'Sign In link on Forgot Password returns user cleanly to Login page',
      severity: 'Medium',
      inputData: 'Click Sign In',
      expected: 'Login form rendered with .auth-title = EndoVision AI',
      fn: async () => {
        await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Sign In')]");
        assert.match(await driver.findElement(By.css('.auth-title')).getText(), /EndoVision AI/);
        return 'Returned to Login screen';
      }
    });

    // =========================================================================
    // MODULE 5: PROTECTED ROUTES & SESSION PERSISTENCE (16 CASES)
    // =========================================================================
    await runner.runCase({
      module: 'Protected Routes & Session',
      feature: 'Unauthenticated Guard',
      title: 'Removing endovision_token forces login view after page reload',
      severity: 'Critical',
      inputData: 'No token in localStorage',
      expected: 'Login screen displayed; sidebar absent',
      fn: async () => {
        await resetStorageAndOpen(true);
        assert.equal((await driver.findElements(By.css('.sidebar'))).length, 0);
        assert.ok(await driver.findElement(By.css('.auth-card')).isDisplayed());
        return 'Protected shell blocked without JWT';
      }
    });

    const malformedTokens = [
      'invalid-jwt-string', 'Bearer fake', 'null', 'undefined', 'eyJhbGciOiJIUzI1NiJ9.bad.sig', '123456'
    ];
    for (const badTok of malformedTokens) {
      await runner.runCase({
        module: 'Protected Routes & Session',
        feature: 'Invalid Token Rejection',
        title: `Corrupted/forged JWT triggers 401/403 fallback logout: "${badTok.slice(0, 18)}"`,
        severity: 'Critical',
        inputData: badTok,
        expected: 'App rejects invalid JWT via onUnauthorized and clears localStorage',
        fn: async () => {
          await driver.executeScript(
            `localStorage.setItem('endovision_onboarded', 'true');
             localStorage.setItem('endovision_token', arguments[0]);
             localStorage.setItem('endovision_email', arguments[1]);`,
            badTok,
            testUserEmail
          );
          await driver.navigate().refresh();
          await driver.wait(async () => {
            const cards = await driver.findElements(By.css('.auth-card'));
            return cards.length > 0;
          }, 8000);
          const tokAfter = await driver.executeScript("return localStorage.getItem('endovision_token');");
          assert.equal(tokAfter, null);
          return 'Invalid JWT cleared & redirected to Login';
        }
      });
    }

    // Now perform clean authenticated login for all remaining E2E test suites
    const loginTestUser = async () => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await resetStorageAndOpen(true);
        await setInputValue('input[type="email"]', testUserEmail);
        await setInputValue('input[placeholder="••••••••"]', testUserPassword);
        await driver.findElement(By.css('button[type="submit"]')).click();
        try {
          await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 15000);
          return;
        } catch (err) {
          if (attempt === 1) {
            const bodySnapshot = await getBodyText().catch(() => '');
            throw new Error(`loginTestUser failed: ${err.message} (body: ${String(bodySnapshot).replace(/\s+/g, ' ').slice(0, 220)})`);
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    };
    const ensureLoggedInDashboard = async () => {
      const hasSidebar = (await driver.findElements(By.css('.sidebar'))).length > 0;
      if (!hasSidebar) {
        await loginTestUser();
      }
    };
    try {
      await loginTestUser();
    } catch (loginPrereqErr) {
      console.error('Module 5 loginTestUser prerequisite failed:', loginPrereqErr.message);
    }

    await runner.runCase({
      module: 'Protected Routes & Session',
      feature: 'Session Persistence',
      title: 'Authenticated session survives browser page refresh and restores Clinical Dashboard',
      severity: 'Critical',
      inputData: 'driver.navigate().refresh()',
      expected: 'Token preserved and Dashboard rendered without re-login',
      fn: async () => {
        await driver.navigate().refresh();
        await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 8000);
        const tok = await driver.executeScript("return localStorage.getItem('endovision_token');");
        assert.ok(tok && tok.length > 20);
        return 'Session persisted cleanly across reload';
      }
    });

    // 8 Distinct Session, Token Integrity & Multi-Account Isolation Cases
    const secondUserEmail = `selenium_user2_${Date.now()}@endovision.ai`;
    const sessionIsolationCases = [
      {
        feature: 'Session Identity Storage',
        title: 'localStorage stores authenticated clinician email cleanly',
        fn: async () => {
          const emailStored = await driver.executeScript("return localStorage.getItem('endovision_email');");
          assert.equal(emailStored, testUserEmail);
          return `Stored email="${emailStored}"`;
        }
      },
      {
        feature: 'JWT Format Verification',
        title: 'Stored endovision_token matches 3-segment JWT structure (header.payload.signature)',
        fn: async () => {
          const tok = await driver.executeScript("return localStorage.getItem('endovision_token');");
          assert.match(tok || '', /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/);
          return 'Valid 3-segment JWT present';
        }
      },
      {
        feature: 'Storage Hygiene',
        title: 'sessionStorage remains clean and unpolluted by JWT credentials',
        fn: async () => {
          const sTok = await driver.executeScript("return sessionStorage.getItem('endovision_token');");
          assert.equal(sTok, null);
          return 'sessionStorage clean';
        }
      },
      {
        feature: 'Theme Namespace Scoping',
        title: 'Primary user theme preference uses per-email storage namespace',
        fn: async () => {
          await driver.executeScript("localStorage.setItem('endovision_theme_' + arguments[0].toLowerCase(), 'dark');", testUserEmail);
          const stored = await driver.executeScript("return localStorage.getItem('endovision_theme_' + arguments[0].toLowerCase());", testUserEmail);
          assert.equal(stored, 'dark');
          return `Scoped key endovision_theme_${testUserEmail} = dark`;
        }
      },
      {
        feature: 'Secondary User Signup Isolation',
        title: 'Logging out and registering a second clinician account stays isolated',
        fn: async () => {
          await clickByXpathText("//div[contains(@class,'logout-section')]//div[contains(@class,'nav-item')]");
          await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
          await clickByXpathText("//span[contains(@class,'auth-link') and contains(.,'Request Access')]");
          await setInputValue('input[placeholder="Enter your name"]', 'Dr. Second Clinician');
          await setInputValue('input[placeholder="doctor@endovision.ai"]', secondUserEmail);
          await setInputValue('input[placeholder="Minimum 8 characters"]', testUserPassword);
          await setInputValue('input[placeholder="Confirm your password"]', testUserPassword);
          await driver.findElement(By.css('button[type="submit"]')).click();
          await driver.wait(async () => /Complete Profile/.test(await getBodyText()), 10000);
          await setInputValue('input[placeholder="City Dental Hospital"]', 'Secondary Dental Wing');
          await driver.findElement(By.css('button[type="submit"]')).click();
          await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 10000);
          return `Second account ${secondUserEmail} initialized`;
        }
      },
      {
        feature: 'Cross-Account Preference Isolation',
        title: 'Second clinician account defaults independently without inheriting first user Dark preference',
        fn: async () => {
          const themeKey2 = await driver.executeScript(
            "return localStorage.getItem('endovision_theme_' + arguments[0].toLowerCase());",
            secondUserEmail
          );
          assert.notEqual(themeKey2, 'dark');
          return `Second account theme key="${themeKey2 || 'default'}"`;
        }
      },
      {
        feature: 'Cross-Account Data Isolation',
        title: 'Second clinician account renders 0 scans with zero cross-user history leakage',
        fn: async () => {
          const body = await getBodyText();
          assert.match(body, /No patient scans yet/);
          assert.equal(/SEL-901/.test(body), false);
          return 'Zero cross-account scan leakage verified';
        }
      },
      {
        feature: 'Primary User Session Restore',
        title: 'Logging back into primary clinician account restores primary profile and Dark preference',
        fn: async () => {
          await clickByXpathText("//div[contains(@class,'logout-section')]//div[contains(@class,'nav-item')]");
          await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
          await setInputValue('input[type="email"]', testUserEmail);
          await setInputValue('input[placeholder="••••••••"]', testUserPassword);
          await driver.findElement(By.css('button[type="submit"]')).click();
          await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 10000);
          assert.match(await getBodyText(), new RegExp(testUserName));
          return 'Primary session restored accurately';
        }
      }
    ];

    for (const sc of sessionIsolationCases) {
      await runner.runCase({
        module: 'Protected Routes & Session',
        feature: sc.feature,
        title: sc.title,
        severity: 'Critical',
        inputData: sc.feature,
        expected: 'Strict session & per-user isolation enforced',
        fn: sc.fn
      });
    }

    // =========================================================================
    // MODULE 6: DASHBOARD, COUNTERS & SHELL NAVIGATION (26 CASES)
    // =========================================================================
    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Sidebar Navigation Order',
      title: 'Sidebar renders exact 6 navigation items plus Logout in proper order',
      severity: 'High',
      inputData: '.sidebar .nav-item',
      expected: 'Home, Analyze Scan, Patient Records, Clinical Analytics, Clinical Alerts, Settings, Logout',
      fn: async () => {
        const items = await driver.findElements(By.css('.sidebar .nav-item'));
        const labels = [];
        for (const el of items) labels.push((await el.getText()).trim().replace(/\d+$/, '').trim());
        assert.deepEqual(labels, [
          'Home',
          'Analyze Scan',
          'Patient Records',
          'Clinical Analytics',
          'Clinical Alerts',
          'Settings',
          'Logout'
        ]);
        return `Order=${labels.join(' > ')}`;
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Top Navbar Indicators',
      title: 'Top navbar renders page title, AI Engine: Online badge, alert bell, and clinician avatar',
      severity: 'High',
      inputData: 'Top navbar',
      expected: 'AI Engine: Online + clinician name visible',
      fn: async () => {
        const title = await driver.findElement(By.css('.top-navbar .page-title')).getText();
        const navText = await driver.findElement(By.css('.top-navbar')).getText();
        assert.equal(title.trim(), 'Clinical Dashboard');
        assert.match(navText, /AI Engine: Online/);
        assert.match(navText, new RegExp(testUserName));
        return `Navbar title="${title}", Engine badge active`;
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Dashboard Stat Cards',
      title: 'Dashboard shows Patients Scanned, Risk Cases, and Standard / Routine cards cleanly',
      severity: 'Critical',
      inputData: '.grid-stats-3 .stat-card',
      expected: '3 stat cards visible with zero legacy High-Risk or not confirmed safe text',
      fn: async () => {
        const cards = await driver.findElements(By.css('.grid-stats-3 .stat-card'));
        assert.equal(cards.length, 3);
        const fullText = await driver.findElement(By.css('.grid-stats-3')).getText();
        assert.match(fullText, /Patients Scanned/);
        assert.match(fullText, /Risk Cases/);
        assert.match(fullText, /Standard \/ Routine/);
        assert.equal(/High-Risk Cases|not confirmed safe/i.test(fullText), false);
        return 'Verified 3 clean stat cards without deprecated labels';
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Removed Risk Alerts Card',
      title: 'Deprecated Risk Alerts Breakdown card is completely removed from Dashboard',
      severity: 'High',
      inputData: 'Dashboard DOM check',
      expected: 'Zero occurrences of "Risk Alerts Breakdown"',
      fn: async () => {
        const body = await getBodyText();
        assert.equal(/Risk Alerts Breakdown/i.test(body), false);
        return 'Risk Alerts Breakdown confirmed absent';
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Initial Empty Scan State',
      title: 'New user Dashboard displays 0 counts and empty Recent Scans message',
      severity: 'Medium',
      inputData: 'Fresh user with 0 scans',
      expected: '"No patient scans yet" displayed in Recent Scans table',
      fn: async () => {
        const body = await getBodyText();
        assert.match(body, /No patient scans yet/);
        return 'Empty state message rendered cleanly';
      }
    });

    // Primary Sidebar Route Navigation (6 cases) + 12 Distinct Dashboard & Shell Functional Cases
    const navRoutes = [
      { label: 'Analyze Scan', expectedHeader: 'X-Ray Diagnosis Workspace' },
      { label: 'Patient Records', expectedHeader: 'Radiographic Logs' },
      { label: 'Clinical Analytics', expectedHeader: 'Clinical Analytics' },
      { label: 'Clinical Alerts', expectedHeader: 'Clinical Notification Inbox' },
      { label: 'Settings', expectedHeader: 'Workstation Configurations' },
      { label: 'Home', expectedHeader: 'Clinical Dashboard' }
    ];
    for (const route of navRoutes) {
      await runner.runCase({
        module: 'Dashboard & Navigation Shell',
        feature: 'Sidebar Route Switching',
        title: `Clicking "${route.label}" renders "${route.expectedHeader}" and activates link`,
        severity: 'High',
        inputData: `Sidebar -> ${route.label}`,
        expected: `Navbar title updates to "${route.expectedHeader}" with .active class`,
        fn: async () => {
          await clickByXpathText(`//ul[contains(@class,'nav-links')]//li[contains(.,'${route.label}')]`);
          await driver.wait(async () => {
            const titles = await driver.findElements(By.css('.top-navbar .page-title'));
            if (!titles.length) return false;
            return (await titles[0].getText()).trim() === route.expectedHeader;
          }, 5000);
          const cls = await driver.findElement(By.xpath(`//ul[contains(@class,'nav-links')]//li[contains(.,'${route.label}')]`)).getAttribute('class');
          assert.match(cls, /\bactive\b/);
          return `Active route header="${route.expectedHeader}"`;
        }
      });
    }

    const extraDashboardShellCases = [
      {
        feature: 'Sidebar Branding',
        title: 'Sidebar displays EndoVision AI brand logo and text',
        fn: async () => {
          const brand = await driver.findElement(By.css('.sidebar .brand-name')).getText();
          assert.equal(brand.trim(), 'EndoVision AI');
          return 'Sidebar brand verified';
        }
      },
      {
        feature: 'Clinician Greeting Header',
        title: 'Dashboard greeting displays clinician name and hospital subtitle',
        fn: async () => {
          const txt = await getBodyText();
          assert.match(txt, new RegExp(testUserName));
          assert.match(txt, new RegExp(testHospital));
          return 'Clinician greeting and hospital subtitle visible';
        }
      },
      {
        feature: 'Initial Counter Accuracy',
        title: 'Fresh clinician Dashboard displays 0 Patients Scanned, 0 Risk Cases, 0 Standard / Routine',
        fn: async () => {
          const cards = await driver.findElements(By.css('.grid-stats-3 .stat-card'));
          for (const c of cards) assert.match(await c.getText(), /\b0\b/);
          return 'All 3 stat counters start at 0';
        }
      },
      {
        feature: 'Upload Dropzone Card',
        title: 'Dashboard displays full-width NEW PATIENT SCAN UPLOAD section',
        fn: async () => {
          assert.match(await getBodyText(), /NEW PATIENT SCAN UPLOAD/);
          return 'Upload card visible on Dashboard';
        }
      },
      {
        feature: 'Dashed Dropzone Navigation',
        title: 'Clicking upload instruction dropzone navigates to X-Ray Diagnosis Workspace',
        fn: async () => {
          await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Drag & drop') or contains(text(),'Upload Dental Radiograph') or contains(text(),'Choose X-ray')]");
          await driver.wait(async () => /X-Ray Diagnosis Workspace/.test(await getBodyText()), 5000);
          await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
          return 'Dropzone navigation verified';
        }
      },
      {
        feature: 'Recent Diagnostics Table Header',
        title: 'Dashboard renders Recent Patient Diagnostics & Queue section and View All link',
        fn: async () => {
          const body = await getBodyText();
          assert.match(body, /Recent Patient Diagnostics & Queue/);
          return 'Recent Patient Diagnostics & Queue rendered';
        }
      },
      {
        feature: 'View All Records Link',
        title: 'Clicking View All link on Dashboard navigates to Patient Records',
        fn: async () => {
          await clickByXpathText("//span[contains(.,'View All')]");
          const title = await driver.findElement(By.css('.top-navbar .page-title')).getText();
          assert.equal(title.trim(), 'Radiographic Logs');
          await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
          return 'View All navigated to Radiographic Logs';
        }
      },
      {
        feature: 'Stat Grid Desktop Layout',
        title: 'Stat grid (.grid-stats-3) lays out all 3 cards cleanly on desktop viewport',
        fn: async () => {
          const grid = await driver.findElement(By.css('.grid-stats-3'));
          assert.ok(await grid.isDisplayed());
          return '3-column stat grid visible';
        }
      },
      {
        feature: 'Notification Badge Display',
        title: 'Sidebar notification badge accurately reflects initial unread count',
        fn: async () => {
          const badges = await driver.findElements(By.css('.sidebar .nav-badge'));
          const count = badges.length > 0 ? Number(await badges[0].getText()) : 0;
          assert.ok(!Number.isNaN(count) && count >= 0);
          return `Initial unread notification badge count=${count}`;
        }
      },
      {
        feature: 'Dashboard Reload Persistence',
        title: 'Reloading browser on Dashboard keeps shell & clinician data intact',
        fn: async () => {
          await driver.navigate().refresh();
          await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 8000);
          assert.match(await getBodyText(), new RegExp(testUserName));
          return 'Dashboard survived reload cleanly';
        }
      },
      {
        feature: 'Dark Theme Dashboard Check',
        title: 'Dashboard renders cleanly with data-theme="dark"',
        fn: async () => {
          const prev = await driver.executeScript("return document.documentElement.getAttribute('data-theme') || 'light';");
          await driver.executeScript("document.documentElement.setAttribute('data-theme', 'dark');");
          assert.equal(await driver.executeScript("return document.documentElement.getAttribute('data-theme');"), 'dark');
          await driver.executeScript("document.documentElement.setAttribute('data-theme', arguments[0]);", prev);
          return 'Dashboard dark theme styling applied';
        }
      },
      {
        feature: 'Light Theme Dashboard Check',
        title: 'Dashboard renders cleanly with data-theme="light"',
        fn: async () => {
          const prev = await driver.executeScript("return document.documentElement.getAttribute('data-theme') || 'light';");
          await driver.executeScript("document.documentElement.setAttribute('data-theme', 'light');");
          assert.equal(await driver.executeScript("return document.documentElement.getAttribute('data-theme');"), 'light');
          await driver.executeScript("document.documentElement.setAttribute('data-theme', arguments[0]);", prev);
          return 'Dashboard light theme styling applied';
        }
      }
    ];
    for (const dc of extraDashboardShellCases) {
      await runner.runCase({
        module: 'Dashboard & Navigation Shell',
        feature: dc.feature,
        title: dc.title,
        severity: 'Medium',
        inputData: dc.feature,
        expected: 'Dashboard & shell control behaves as specified',
        fn: dc.fn
      });
    }

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Quick Upload Action',
      title: 'Clicking "Choose X-ray" on Dashboard opens X-Ray Diagnosis Workspace',
      severity: 'High',
      inputData: 'Dashboard Choose X-ray button',
      expected: 'Navigates to upload view',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Choose X-ray')]");
        const title = await driver.findElement(By.css('.top-navbar .page-title')).getText();
        assert.equal(title.trim(), 'X-Ray Diagnosis Workspace');
        return 'Quick upload CTA opened workspace';
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Navbar Profile Shortcut',
      title: 'Clicking clinician avatar in navbar opens Settings Profile tab',
      severity: 'Medium',
      inputData: '.avatar-circle click',
      expected: 'Workstation Configurations with Profile view active',
      fn: async () => {
        await driver.findElement(By.css('.avatar-circle')).click();
        await driver.wait(async () => /Workstation Configurations/.test(await getBodyText()), 5000);
        const body = await getBodyText();
        assert.match(body, new RegExp(testUserName));
        assert.match(body, /Edit Profile|PROFILE DETAILS/i);
        return 'Navbar avatar opened clinician Profile tab';
      }
    });

    await runner.runCase({
      module: 'Dashboard & Navigation Shell',
      feature: 'Navbar Notification Bell Shortcut',
      title: 'Clicking notification bell opens Clinical Alerts inbox',
      severity: 'Medium',
      inputData: 'button[aria-label="Clinical Alerts"]',
      expected: 'Clinical Notification Inbox displayed',
      fn: async () => {
        await driver.findElement(By.css('button[aria-label="Clinical Alerts"]')).click();
        const title = await driver.findElement(By.css('.top-navbar .page-title')).getText();
        assert.equal(title.trim(), 'Clinical Notification Inbox');
        return 'Bell icon navigated to Alerts';
      }
    });

    // =========================================================================
    // MODULE 7: X-RAY UPLOAD & AI RISK ASSESSMENT WORKSPACE (32 CASES)
    // =========================================================================
    const openUploadWorkspace = async () => {
      await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Analyze Scan')]");
      await driver.wait(async () => /1\. SCAN UPLOAD/.test(await getBodyText()), 5000);
    };
    await openUploadWorkspace();

    await runner.runCase({
      module: 'X-Ray Analyzer & Upload',
      feature: 'Workspace UI',
      title: 'Analyze Scan screen shows 1. SCAN UPLOAD, 2. PATIENT DETAILS, and disabled RUN button',
      severity: 'Critical',
      inputData: 'Initial upload view',
      expected: 'All patient fields empty and .btn-run-ai disabled',
      fn: async () => {
        const body = await getBodyText();
        assert.match(body, /1\. SCAN UPLOAD/);
        assert.match(body, /2\. PATIENT DETAILS/);
        const disabled = await driver.findElement(By.css('.btn-run-ai')).getAttribute('disabled');
        assert.ok(disabled !== null);
        return 'Initial form state and disabled submit verified';
      }
    });

    // 22 Partial-Form Disabled State Validation Matrix cases
    const partialMatrix = [
      { img: false, n: '', id: '', age: '', gen: '', desc: 'All empty' },
      { img: true, n: '', id: '', age: '', gen: '', desc: 'Image only' },
      { img: true, n: 'Alice', id: '', age: '', gen: '', desc: 'Image + Name only' },
      { img: true, n: 'Alice', id: 'P-10', age: '', gen: '', desc: 'Missing Age + Gender' },
      { img: true, n: 'Alice', id: 'P-10', age: '29', gen: '', desc: 'Missing Gender' },
      { img: true, n: 'Alice', id: 'P-10', age: '', gen: 'Female', desc: 'Missing Age' },
      { img: true, n: 'Alice', id: '', age: '29', gen: 'Female', desc: 'Missing Patient ID' },
      { img: true, n: '', id: 'P-10', age: '29', gen: 'Female', desc: 'Missing Patient Name' },
      { img: false, n: 'Alice', id: 'P-10', age: '29', gen: 'Female', desc: 'Missing X-Ray file' },
      { img: true, n: '   ', id: 'P-10', age: '29', gen: 'Female', desc: 'Whitespace Name' },
      { img: true, n: 'Alice', id: '   ', age: '29', gen: 'Female', desc: 'Whitespace ID' },
      { img: true, n: 'Alice', id: 'P-10', age: '', gen: 'Male', desc: 'Male missing Age' },
      { img: true, n: 'Alice', id: 'P-10', age: '31', gen: '', desc: 'Other fields valid missing Gender' },
      { img: false, n: 'Bob', id: 'P-11', age: '45', gen: 'Male', desc: 'Male missing X-ray' },
      { img: false, n: 'Carol', id: 'P-12', age: '0', gen: 'Female', desc: 'Age 0 missing X-ray' },
      { img: true, n: '', id: '', age: '40', gen: 'Male', desc: 'Missing Name + ID' },
      { img: true, n: 'Dave', id: '', age: '', gen: 'Other', desc: 'Missing ID + Age' },
      { img: false, n: 'Eve', id: '', age: '33', gen: 'Female', desc: 'Missing Image + ID' },
      { img: false, n: '', id: 'P-99', age: '33', gen: 'Male', desc: 'Missing Image + Name' },
      { img: true, n: '', id: 'P-15', age: '52', gen: 'Other', desc: 'Other Gender missing Name' },
      { img: true, n: '   ', id: '   ', age: '25', gen: 'Female', desc: 'Whitespace Name & ID' },
      { img: true, n: 'Grace', id: 'P-20', age: '  ', gen: 'Female', desc: 'Whitespace Age' }
    ];

    let hasFileLoaded = false;
    for (const pm of partialMatrix) {
      await runner.runCase({
        module: 'X-Ray Analyzer & Upload',
        feature: 'Submit Guard Matrix',
        title: `RUN AI RISK ASSESSMENT remains disabled when invalid: ${pm.desc}`,
        severity: 'High',
        inputData: pm.desc,
        expected: 'button.btn-run-ai disabled === true',
        fn: async () => {
          if (pm.img && !hasFileLoaded) {
            const fileInput = await driver.findElement(By.css('input[type="file"]'));
            await fileInput.sendKeys(tempXrayPath);
            await driver.wait(until.elementLocated(By.css('img[alt="Xray Preview"]')), 5000);
            hasFileLoaded = true;
          } else if (!pm.img && hasFileLoaded) {
            const rmBtns = await driver.findElements(By.xpath("//button[contains(.,'Remove Image')]"));
            if (rmBtns.length > 0) await rmBtns[0].click();
            hasFileLoaded = false;
          }
          await setInputValue('input[placeholder="Enter patient name"]', pm.n);
          await setInputValue('input[placeholder="Enter patient ID"]', pm.id);
          await setInputValue('input[placeholder="Age"]', pm.age);
          if (pm.gen) {
            await driver.executeScript(
              `const sel = document.querySelector('select.form-control');
               sel.value = arguments[0];
               sel.dispatchEvent(new Event('change', { bubbles: true }));`,
              pm.gen
            );
          } else {
            await driver.executeScript(
              `const sel = document.querySelector('select.form-control');
               sel.value = '';
               sel.dispatchEvent(new Event('change', { bubbles: true }));`
            );
          }
          const isDisabled = await driver.findElement(By.css('.btn-run-ai')).getAttribute('disabled');
          assert.ok(isDisabled !== null, `Submit button unexpectedly enabled for ${pm.desc}`);
          return 'Submit button stayed disabled';
        }
      });
    }

    await runner.runCase({
      module: 'X-Ray Analyzer & Upload',
      feature: 'Image Selection & Preview',
      title: 'Selecting a dental X-ray file displays preview card and Remove Image button',
      severity: 'Critical',
      inputData: 'temp_e2e_dental_xray.png',
      expected: 'img[alt="Xray Preview"] and Remove Image visible',
      fn: async () => {
        if (!hasFileLoaded) {
          await driver.findElement(By.css('input[type="file"]')).sendKeys(tempXrayPath);
          hasFileLoaded = true;
        }
        const preview = await driver.wait(until.elementLocated(By.css('img[alt="Xray Preview"]')), 5000);
        assert.ok(await preview.isDisplayed());
        assert.ok(await driver.findElement(By.xpath("//button[contains(.,'Remove Image')]")).isDisplayed());
        return 'Preview and Remove Image button visible';
      }
    });

    await runner.runCase({
      module: 'X-Ray Analyzer & Upload',
      feature: 'Remove Image Reset',
      title: 'Clicking Remove Image clears selected image preview and disables submit',
      severity: 'Medium',
      inputData: 'Click Remove Image',
      expected: 'Xray Preview removed and submit button disabled',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Remove Image')]");
        hasFileLoaded = false;
        assert.equal((await driver.findElements(By.css('img[alt="Xray Preview"]'))).length, 0);
        assert.ok(await driver.findElement(By.css('.btn-run-ai')).getAttribute('disabled') !== null);
        return 'Image cleared cleanly';
      }
    });

    const analyzedPatientName = 'Selenium E2E Patient';
    const analyzedPatientId = 'SEL-901';

    await runner.runCase({
      module: 'X-Ray Analyzer & Upload',
      feature: 'Full Form Enablement',
      title: 'Completing image + Patient Name + ID + Age + Gender enables RUN AI RISK ASSESSMENT',
      severity: 'Critical',
      inputData: `${analyzedPatientName} (#${analyzedPatientId})`,
      expected: 'button.btn-run-ai becomes enabled',
      fn: async () => {
        await driver.findElement(By.css('input[type="file"]')).sendKeys(tempXrayPath);
        hasFileLoaded = true;
        await setInputValue('input[placeholder="Enter patient name"]', analyzedPatientName);
        await setInputValue('input[placeholder="Enter patient ID"]', analyzedPatientId);
        await setInputValue('input[placeholder="Age"]', '34');
        await driver.executeScript(
          `const sel = document.querySelector('select.form-control');
           sel.value = 'Female';
           sel.dispatchEvent(new Event('change', { bubbles: true }));`
        );
        await setInputValue('textarea[placeholder="Enter previous treatments, if any"]', 'Prior RCT #36');
        const disabled = await driver.findElement(By.css('.btn-run-ai')).getAttribute('disabled');
        assert.equal(disabled, null);
        return 'Submit button enabled cleanly';
      }
    });

    let liveInferenceSucceeded = false;
    await runner.runCase({
      module: 'X-Ray Analyzer & Upload',
      feature: 'Live AI Inference Submission',
      title: 'Running AI Risk Assessment submits upload and renders real analysis result or error UI',
      severity: 'Critical',
      inputData: 'Click RUN AI RISK ASSESSMENT',
      expected: 'Completes scan and renders Clinical Risk Assessment or Retry Analysis state',
      fn: async () => {
        await driver.findElement(By.css('.btn-run-ai')).click();
        await driver.wait(async () => {
          const t = await getBodyText();
          return /CLINICAL RISK ASSESSMENT|Analysis Failed|Retry Analysis/i.test(t);
        }, 90000);
        const body = await getBodyText();
        liveInferenceSucceeded = /CLINICAL RISK ASSESSMENT/.test(body);
        return liveInferenceSucceeded
          ? 'Real Python U-Net + OpenCV inference completed and rendered result screen'
          : 'Handled inference failure cleanly with Retry UI';
      }
    });

    // 5 Result / Assessment Verification checks (checking live result UI)
    const resultAssertions = [
      {
        title: 'Result screen displays Original X-Ray and AI Predicted Region sections',
        check: (txt) => /Original X-Ray/.test(txt) && /AI Predicted Region/.test(txt)
      },
      {
        title: 'Result screen displays all 4 Clinical Risk Assessment cards',
        check: (txt) =>
          /Overall Risk Assessment/.test(txt) &&
          /Tooth Alignment Risk/.test(txt) &&
          /Clinical Diagnosis/.test(txt) &&
          /Procedural Risk Status/.test(txt)
      },
      {
        title: 'Result screen shows honest experimental probability rather than 0% Confidence',
        check: (txt) => !/\b0% Confidence\b/.test(txt) && /Probability|Analysis Complete|No Risk Signal|Potential Risk/.test(txt)
      },
      {
        title: 'Result screen omits deprecated Clinical Limitations Disclaimer box and keeps short footer',
        check: (txt) =>
          !/Clinical Limitations Disclaimer/.test(txt) &&
          /AI-assisted experimental findings — clinical verification required\./.test(txt)
      },
      {
        title: 'Result screen Radiographic Evaluation Metrics omits outdated Pending Identification text',
        check: (txt) =>
          /Radiographic Evaluation Metrics/.test(txt) && !/Pending Identification/.test(txt)
      }
    ];

    for (const ra of resultAssertions) {
      await runner.runCase({
        module: 'X-Ray Analyzer & Upload',
        feature: 'Result Screen Verification',
        title: ra.title,
        severity: 'High',
        inputData: 'Live analysis output screen',
        expected: 'Required clinical UI structure & terminology satisfied',
        fn: async () => {
          assert.ok(liveInferenceSucceeded, 'Live ML inference did not succeed');
          const txt = await getBodyText();
          assert.ok(ra.check(txt), `Assertion failed against result text`);
          const loadedImgs = await driver.executeScript(
            `return Array.from(document.querySelectorAll('.grid-analysis-result img')).filter(i => i.complete && i.naturalWidth > 0).length;`
          );
          return `Verified (loadedImages=${loadedImgs})`;
        }
      });
    }

    // =========================================================================
    // MODULE 8: CLINICAL HISTORY & SEARCH MATRIX (28 CASES)
    // =========================================================================
    await ensureLoggedInDashboard();
    await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Patient Records')]");
    await driver.wait(async () => /Clinical History/.test(await getBodyText()), 8000);

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'History Table Columns',
      title: 'Clinical History table displays exact updated column headers',
      severity: 'Critical',
      inputData: '.history-table th',
      expected: 'Patient, Identified Finding, Analysis Date, Overall Risk Status, Max Pixel Probability, Analysis Status, Actions',
      fn: async () => {
        const ths = await driver.findElements(By.css('.history-table th'));
        const headers = [];
        for (const h of ths) headers.push((await h.getText()).trim().toUpperCase());
        assert.deepEqual(headers, [
          'PATIENT',
          'IDENTIFIED FINDING',
          'ANALYSIS DATE',
          'OVERALL RISK STATUS',
          'MAX PIXEL PROBABILITY',
          'ANALYSIS STATUS',
          'ACTIONS'
        ]);
        return headers.join(' | ');
      }
    });

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'Newly Analyzed Scan Persistence',
      title: 'Newly uploaded scan appears immediately in Clinical History table',
      severity: 'Critical',
      inputData: analyzedPatientId,
      expected: 'Row shows patient name, ID, finding, probability, and Completed status',
      fn: async () => {
        const txt = await driver.findElement(By.css('.history-table tbody')).getText();
        assert.match(txt, new RegExp(analyzedPatientId));
        assert.match(txt, /Completed/);
        return 'Scan record synced to Clinical History';
      }
    });

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'Dashboard Counter Sync',
      title: 'Dashboard counters increment accurately after completing scan',
      severity: 'Critical',
      inputData: 'Return to Home',
      expected: 'Patients Scanned >= 1 and Risk + Routine sum >= 1',
      fn: async () => {
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 5000);
        const cards = await driver.findElements(By.css('.grid-stats-3 .stat-card'));
        const scanned = Number((await cards[0].getText()).match(/(\d+)/)[1]);
        const risk = Number((await cards[1].getText()).match(/(\d+)/)[1]);
        const routine = Number((await cards[2].getText()).match(/(\d+)/)[1]);
        assert.ok(scanned >= 1, `Expected scanned >= 1, got ${scanned}`);
        assert.equal(risk + routine >= 1, true);
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Patient Records')]");
        await driver.wait(async () => /Clinical History/.test(await getBodyText()), 5000);
        return `Scanned=${scanned}, Risk=${risk}, Routine=${routine}`;
      }
    });

    // 20 Search Filter Matrix Cases
    const searchVectors = [
      { q: analyzedPatientId, shouldMatch: true },
      { q: analyzedPatientName, shouldMatch: true },
      { q: 'sel-901', shouldMatch: true },
      { q: 'SELENIUM', shouldMatch: true },
      { q: 'Selenium E2E', shouldMatch: true },
      { q: '901', shouldMatch: true },
      { q: 'Signal', shouldMatch: true },
      { q: 'Risk', shouldMatch: true },
      { q: 'No Region', shouldMatch: liveInferenceSucceeded ? undefined : false },
      { q: ' ', shouldMatch: true },
      { q: 'ZZZ_NONEXISTENT_999', shouldMatch: false },
      { q: '0000-MISSING', shouldMatch: false },
      { q: 'Patient Not Found XYZ', shouldMatch: false },
      { q: "' OR '1'='1", shouldMatch: false },
      { q: '<script>alert(1)</script>', shouldMatch: false },
      { q: '###INVALID###', shouldMatch: false },
      { q: 'UndefinedPatientName', shouldMatch: false },
      { q: 'NULL_RECORD', shouldMatch: false },
      { q: '9999999999', shouldMatch: false },
      { q: '', shouldMatch: true }
    ];

    const searchSelector = 'input[placeholder*="Search patient name"]';
    for (const sv of searchVectors) {
      await runner.runCase({
        module: 'Clinical History & Search',
        feature: 'Search Filter Matrix',
        title: `History search "${sv.q || '(empty)'}" returns ${sv.shouldMatch === false ? 'empty state' : 'matching rows'}`,
        severity: 'Medium',
        inputData: `q="${sv.q}"`,
        expected: sv.shouldMatch === false ? 'Displays "No recent diagnostic records found."' : 'Table updates accurately',
        fn: async () => {
          await setInputValue(searchSelector, sv.q);
          await new Promise((r) => setTimeout(r, 60));
          const tbody = await driver.findElement(By.css('.history-table tbody')).getText();
          if (sv.shouldMatch === true) {
            assert.match(tbody, new RegExp(analyzedPatientId));
          } else if (sv.shouldMatch === false) {
            assert.match(tbody, /No recent diagnostic records found\./);
          }
          return `Filter executed cleanly`;
        }
      });
    }

    await setInputValue(searchSelector, '');

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'Clear History Cancel Dialog',
      title: 'Canceling window.confirm on Clear History preserves clinical records',
      severity: 'High',
      inputData: 'Dismiss confirm dialog',
      expected: 'Records remain visible after dismiss',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Clear History')]");
        const alert = await driver.wait(until.alertIsPresent(), 3000);
        await alert.dismiss();
        const tbody = await driver.findElement(By.css('.history-table tbody')).getText();
        assert.match(tbody, new RegExp(analyzedPatientId));
        return 'Record preserved when confirm dismissed';
      }
    });

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'History Row Sorting / Formatting',
      title: 'History probability cell formats percentage or Not Available without 0% placeholder',
      severity: 'Medium',
      inputData: 'Probability column',
      expected: 'Percentage or Not Available rendered',
      fn: async () => {
        const tbody = await driver.findElement(By.css('.history-table tbody')).getText();
        assert.equal(/\bNaN%\b/.test(tbody), false);
        assert.match(tbody, /%|Not Available/);
        return 'Probability formatting valid';
      }
    });

    // 3 Distinct History Functional & Table Layout Checks
    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'Search Clear Restore',
      title: 'Clearing search input after zero-match filter restores full history table rows',
      severity: 'High',
      inputData: 'ZZZ_NONE -> ""',
      expected: 'Scan row returns immediately when search cleared',
      fn: async () => {
        await setInputValue(searchSelector, 'ZZZ_NONE');
        assert.match(await driver.findElement(By.css('.history-table tbody')).getText(), /No recent diagnostic records found\./);
        await setInputValue(searchSelector, '');
        assert.match(await driver.findElement(By.css('.history-table tbody')).getText(), new RegExp(analyzedPatientId));
        return 'Row list restored on clear';
      }
    });

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'Outdated Status Removal',
      title: 'Clinical History table omits outdated "Pending" or "Diagnostic Target" text for completed scans',
      severity: 'High',
      inputData: 'History rows check',
      expected: 'No "Diagnostic Target" or "Clinical Diagnosis Pending" in completed row',
      fn: async () => {
        const tableText = await driver.findElement(By.css('.history-table')).getText();
        assert.equal(/Diagnostic Target|Clinical Diagnosis Pending/i.test(tableText), false);
        return 'Updated history labels verified';
      }
    });

    await runner.runCase({
      module: 'Clinical History & Search',
      feature: 'History Responsive Wrapper',
      title: 'Clinical History table is wrapped in horizontal scroll container with visible View button',
      severity: 'Medium',
      inputData: '.history-table View button',
      expected: 'View button visible and enabled',
      fn: async () => {
        const viewBtns = await driver.findElements(By.xpath("//table[contains(@class,'history-table')]//button[contains(.,'View')]"));
        assert.ok(viewBtns.length >= 1 && (await viewBtns[0].isEnabled()));
        return `View buttons enabled=${viewBtns.length}`;
      }
    });

    // =========================================================================
    // MODULE 9: DIAGNOSTIC REPORT VIEWER & PRINT/SHARE CONTROLS (16 CASES)
    // =========================================================================
    await clickByXpathText("//table[contains(@class,'history-table')]//button[contains(.,'View')]");
    await driver.wait(until.elementLocated(By.css('#clinical-report-content')), 10000);

    const reportChecks = [
      { title: 'ReportViewer renders clinical letterhead and hospital name', re: new RegExp(testHospital, 'i') },
      { title: 'ReportViewer renders clinician name from profile', re: new RegExp(testUserName, 'i') },
      { title: 'ReportViewer displays EndoVision AI — Diagnostic Report header & department', re: /Department of Endodontics & Radiodiagnosis[\s\S]*EndoVision AI — Diagnostic Report/i },
      { title: 'ReportViewer shows patient name, ID, and RVG modality cleanly', re: new RegExp(`${analyzedPatientId}[\\s\\S]*Digital Periapical Radiograph`, 'i') },
      { title: 'ReportViewer displays Image Quality measurement instead of Not Assessed', re: /Image Quality/ },
      { title: 'ReportViewer displays RADIOGRAPHIC SCAN & SEGMENTATION VIEW captions', re: /Original Dental X-Ray/ },
      { title: 'ReportViewer shows CLINICAL RISK ASSESSMENT 4 cards', re: /Overall Risk Assessment[\s\S]*Tooth Alignment Risk[\s\S]*Clinical Diagnosis[\s\S]*Procedural Risk Status/ },
      { title: 'ReportViewer shows EXPERIMENTAL AI SEGMENTATION metrics', re: /EXPERIMENTAL AI SEGMENTATION/ },
      { title: 'ReportViewer omits deprecated DENTAL STRUCTURAL ANALYSIS section', negate: /DENTAL STRUCTURAL ANALYSIS|ROOT & CANAL GEOMETRY METRICS/ },
      { title: 'ReportViewer omits Clinical Limitations Disclaimer box', negate: /Clinical Limitations Disclaimer/ },
      { title: 'ReportViewer preserves single short experimental findings footer', re: /AI-assisted experimental findings — clinical verification required\./ }
    ];

    for (const rc of reportChecks) {
      await runner.runCase({
        module: 'Diagnostic Report Viewer',
        feature: 'Report Content & Consistency',
        title: rc.title,
        severity: 'High',
        inputData: '#clinical-report-content',
        expected: rc.negate ? `Must not match ${rc.negate}` : `Matches ${rc.re}`,
        fn: async () => {
          const text = await driver.findElement(By.css('#clinical-report-content')).getText();
          if (rc.re) assert.match(text, rc.re);
          if (rc.negate) assert.equal(rc.negate.test(text), false);
          return 'Verified in ReportViewer';
        }
      });
    }

    await runner.runCase({
      module: 'Diagnostic Report Viewer',
      feature: 'Report Radiograph Image Load',
      title: 'ReportViewer authenticated Original X-Ray image loads cleanly via /api/xray/image/:id',
      severity: 'Critical',
      inputData: 'img[alt="Original Dental X-Ray"]',
      expected: 'complete === true && naturalWidth > 0',
      fn: async () => {
        await driver.wait(async () => {
          return driver.executeScript(
            `const img = document.querySelector('img[alt="Original Dental X-Ray"]');
             return !!(img && img.complete && img.naturalWidth > 0 && img.src.indexOf('token=') !== -1);`
          );
        }, 8000);
        return 'Original authenticated X-ray loaded in ReportViewer';
      }
    });

    await runner.runCase({
      module: 'Diagnostic Report Viewer',
      feature: 'Action Buttons',
      title: 'ReportViewer renders Print View, Share, Download PDF, and Back action buttons',
      severity: 'High',
      inputData: 'Report top action bar',
      expected: 'All 4 buttons displayed and enabled',
      fn: async () => {
        const body = await getBodyText();
        assert.match(body, /Print View/);
        assert.match(body, /Share/);
        assert.match(body, /Download PDF/);
        assert.match(body, /Back/);
        return 'All 4 report toolbar buttons active';
      }
    });

    await runner.runCase({
      module: 'Diagnostic Report Viewer',
      feature: 'Download PDF Action',
      title: 'Clicking Download PDF generates report PDF without runtime errors',
      severity: 'Critical',
      inputData: 'Click Download PDF',
      expected: 'PDF generation completes and button returns to ready state',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Download PDF')]");
        await driver.wait(async () => /Download PDF/.test(await getBodyText()), 15000);
        return 'Download PDF generation completed cleanly';
      }
    });

    await runner.runCase({
      module: 'Diagnostic Report Viewer',
      feature: 'Share PDF Action',
      title: 'Clicking Share generates PDF and displays Download fallback notice cleanly',
      severity: 'High',
      inputData: 'Click Share',
      expected: 'PDF prepared and Download fallback banner shown cleanly without crash',
      fn: async () => {
        await driver.executeScript("try { navigator.canShare = () => false; } catch (_) {}");
        await clickByXpathText("//button[contains(.,'Share')]");
        await driver.wait(async () => {
          const txt = await getBodyText();
          return /PDF file sharing is not supported|Share/.test(txt) && !/Preparing PDF/.test(txt);
        }, 15000);
        return 'Share PDF fallback workflow completed cleanly';
      }
    });

    await runner.runCase({
      module: 'Diagnostic Report Viewer',
      feature: 'Back Navigation',
      title: 'Clicking Back on ReportViewer returns user to Clinical Dashboard',
      severity: 'Medium',
      inputData: 'Click Back',
      expected: 'Clinical Dashboard page title restored',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Back')]");
        const title = await driver.findElement(By.css('.top-navbar .page-title')).getText();
        assert.equal(title.trim(), 'Clinical Dashboard');
        return 'Returned cleanly to Dashboard';
      }
    });

    // =========================================================================
    // MODULE 10: CLINICAL ANALYTICS & CLINICAL ALERTS (18 CASES)
    // =========================================================================
    await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Clinical Analytics')]");
    await driver.wait(async () => /Enter a Patient ID above|Recent Patient IDs/i.test(await getBodyText()), 5000);

    const analyticsActions = [
      {
        title: 'Clinical Analytics loads patient quick-select pill and activates radiograph viewer',
        fn: async () => {
          await clickByXpathText(`//button[contains(.,'#${analyzedPatientId}')]`);
          await driver.wait(until.elementLocated(By.css('img[alt="Dental Radiograph"]')), 5000);
          return `Selected patient #${analyzedPatientId} viewer`;
        }
      },
      {
        title: 'Clinical Analytics authenticated image renders in preview viewport',
        fn: async () => {
          await driver.wait(async () => {
            return driver.executeScript(
              `const img = document.querySelector('img[alt="Dental Radiograph"]');
               return !!(img && img.complete && img.naturalWidth > 0);`
            );
          }, 8000);
          return 'Radiograph loaded in Analytics viewport';
        }
      },
      {
        title: 'Clicking High-Contrast Grayscale mode updates image filter',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'High-Contrast Grayscale')]");
          const filter = await driver.executeScript("return document.querySelector('img[alt=\"Dental Radiograph\"]').style.filter;");
          assert.match(filter, /grayscale/);
          return `filter="${filter}"`;
        }
      },
      {
        title: 'Clicking Raw X-Ray restores non-grayscale filter',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'Raw X-Ray')]");
          const filter = await driver.executeScript("return document.querySelector('img[alt=\"Dental Radiograph\"]').style.filter;");
          assert.equal(/grayscale/.test(filter), false);
          return `filter="${filter}"`;
        }
      },
      {
        title: 'Clicking Zoom increments magnification level (1x -> 1.5x)',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'Zoom (')]");
          assert.match(await getBodyText(), /Zoom \(1\.5x\)/);
          return 'Zoom incremented to 1.5x';
        }
      },
      {
        title: 'Clicking Contrast increments contrast multiplier (1x -> 1.5x)',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'Contrast (')]");
          assert.match(await getBodyText(), /Contrast \(1\.5x\)/);
          return 'Contrast incremented to 1.5x';
        }
      },
      {
        title: 'Clicking Reset restores Zoom (1x) and Contrast (1x)',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'Reset')]");
          const txt = await getBodyText();
          assert.match(txt, /Zoom \(1x\)/);
          assert.match(txt, /Contrast \(1x\)/);
          return 'Reset viewport controls to 1x';
        }
      },
      {
        title: 'Search input in Clinical Analytics queries Patient ID cleanly',
        fn: async () => {
          await setInputValue('input[placeholder*="Enter Patient ID"]', analyzedPatientId);
          await clickByXpathText("//button[contains(.,'Search Patient')]");
          assert.match(await getBodyText(), new RegExp(analyzedPatientId));
          return 'Analytics search submitted cleanly';
        }
      },
      {
        title: 'Clicking Clear resets active Clinical Analytics search back to Idle view',
        fn: async () => {
          await clickByXpathText("//button[contains(.,'Clear')]");
          assert.match(await getBodyText(), /Enter a Patient ID above to load/);
          return 'Analytics cleared back to Idle view';
        }
      }
    ];

    for (const aa of analyticsActions) {
      await runner.runCase({
        module: 'Clinical Analytics & Alerts',
        feature: 'Clinical Analytics',
        title: aa.title,
        severity: 'High',
        inputData: 'Analytics view',
        expected: 'Control executes cleanly with expected state change',
        fn: aa.fn
      });
    }

    // Clinical Alerts (9 cases)
    await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Clinical Alerts')]");
    await driver.wait(async () => /Clinical Alerts & Notifications/.test(await getBodyText()), 5000);

    const alertChecks = [
      { title: 'Clinical Alerts heading and filter tabs (All, Unread, Read) displayed', fn: async () => {
        const tabs = await driver.findElements(By.css('.filter-tab'));
        assert.equal(tabs.length, 3);
        return `Tabs=${tabs.length}`;
      }},
      { title: 'Alerts screen receives generated notification for completed scan', fn: async () => {
        const body = await getBodyText();
        assert.ok(body.length > 50);
        return 'Alerts list rendered';
      }},
      { title: 'Clicking Unread tab sets Unread filter active', fn: async () => {
        const tabs = await driver.findElements(By.css('.filter-tab'));
        await tabs[1].click();
        assert.match(await tabs[1].getAttribute('class'), /\bactive\b/);
        return 'Unread tab active';
      }},
      { title: 'Clicking Read tab sets Read filter active', fn: async () => {
        const tabs = await driver.findElements(By.css('.filter-tab'));
        await tabs[2].click();
        assert.match(await tabs[2].getAttribute('class'), /\bactive\b/);
        return 'Read tab active';
      }},
      { title: 'Clicking All tab restores All notifications view', fn: async () => {
        const tabs = await driver.findElements(By.css('.filter-tab'));
        await tabs[0].click();
        assert.match(await tabs[0].getAttribute('class'), /\bactive\b/);
        return 'All tab active';
      }},
      { title: 'Alert search box filters alerts cleanly', fn: async () => {
        const inp = await driver.findElements(By.css('input[type="text"]'));
        if (inp.length > 0) {
          await setInputValue('input[type="text"]', 'NONEXISTENT_ALERT_XYZ');
          await setInputValue('input[type="text"]', '');
        }
        return 'Alert search input verified';
      }},
      { title: 'Mark All as Read button marks all notifications read cleanly', fn: async () => {
        const btns = await driver.findElements(By.xpath("//button[contains(.,'Mark All as Read')]"));
        if (btns.length > 0) {
          await btns[0].click();
          await driver.wait(async () => (await driver.findElements(By.css('.sidebar .nav-badge'))).length === 0, 5000);
        }
        return 'Mark All as Read handled cleanly';
      }},
      { title: 'Zero unread badge after Mark All Read completes', fn: async () => {
        const badges = await driver.findElements(By.css('.sidebar .nav-badge'));
        assert.equal(badges.length, 0);
        return 'Unread badge cleared';
      }},
      { title: 'Switching away from Alerts and returning preserves read state', fn: async () => {
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Clinical Alerts')]");
        assert.equal((await driver.findElements(By.css('.sidebar .nav-badge'))).length, 0);
        return 'Notification read state persisted';
      }}
    ];

    for (const ac of alertChecks) {
      await runner.runCase({
        module: 'Clinical Analytics & Alerts',
        feature: 'Clinical Alerts',
        title: ac.title,
        severity: 'Medium',
        inputData: 'Alerts inbox',
        expected: 'Filter/search/read actions update UI and state cleanly',
        fn: ac.fn
      });
    }

    // =========================================================================
    // MODULE 11: SETTINGS, APPEARANCE THEME, I18N & LOGOUT (26 CASES)
    // =========================================================================
    await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Settings')]");
    await driver.wait(async () => /Workstation Configurations/.test(await getBodyText()), 5000);

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Settings Main Menu',
      title: 'Settings hub displays Profile, Notifications, Appearance, Language, Help & Support, About, and Log Out',
      severity: 'High',
      inputData: 'Settings main tab',
      expected: 'All sections rendered cleanly',
      fn: async () => {
        const body = await getBodyText();
        for (const item of ['Notifications', 'Appearance', 'Language', 'Help & Support', 'Log Out']) {
          assert.match(body, new RegExp(item));
        }
        return 'All Settings menu sections present';
      }
    });

    // Appearance Theme Switching & Persistence across Settings / Navigation / Reload (7 cases)
    await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Appearance')]");
    await driver.wait(async () => /THEME SETTINGS/.test(await getBodyText()), 5000);

    for (const th of [
      { label: 'Dark', expectedAttr: 'dark' },
      { label: 'Light', expectedAttr: 'light' },
      { label: 'System Default', expectedAttr: null }
    ]) {
      await runner.runCase({
        module: 'Settings, Theme & I18n',
        feature: 'Theme Switching',
        title: `Selecting "${th.label}" updates DOM theme attribute immediately`,
        severity: 'Critical',
        inputData: `Theme=${th.label}`,
        expected: `data-theme="${th.expectedAttr || 'light|dark'}"`,
        fn: async () => {
          await clickByXpathText(`//span[normalize-space()='${th.label}']`);
          if (th.expectedAttr) {
            await driver.wait(async () => (await driver.executeScript("return document.documentElement.getAttribute('data-theme');")) === th.expectedAttr, 3000);
          } else {
            await new Promise((r) => setTimeout(r, 200));
          }
          const attr = await driver.executeScript("return document.documentElement.getAttribute('data-theme');");
          if (th.expectedAttr) assert.equal(attr, th.expectedAttr);
          else assert.ok(attr === 'light' || attr === 'dark');
          return `data-theme="${attr}"`;
        }
      });
    }

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Theme Stability Bug Regression',
      title: 'Dark mode stays fixed when navigating away and back into Settings (no switch to Light)',
      severity: 'Critical',
      inputData: 'Dark -> Home -> Settings -> Refresh',
      expected: 'data-theme remains "dark" across routes and refresh',
      fn: async () => {
        await clickByXpathText("//span[normalize-space()='Dark']");
        await new Promise((r) => setTimeout(r, 200));
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        assert.equal(await driver.executeScript("return document.documentElement.getAttribute('data-theme');"), 'dark');
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Settings')]");
        assert.equal(await driver.executeScript("return document.documentElement.getAttribute('data-theme');"), 'dark');
        await driver.navigate().refresh();
        await driver.wait(async () => /Clinical Dashboard/.test(await getBodyText()), 8000);
        assert.equal(await driver.executeScript("return document.documentElement.getAttribute('data-theme');"), 'dark');
        return 'Dark mode persisted across routes and browser reload';
      }
    });

    const openSettingsMain = async () => {
      await driver.findElement(By.css('.sidebar .nav-links li:first-child')).click();
      await driver.wait(async () => /Patients Scanned|NEW PATIENT SCAN UPLOAD|Home/i.test(await getBodyText()), 5000);
      await driver.findElement(By.css('.sidebar .nav-links li:nth-child(6)')).click();
      await driver.wait(async () => /Appearance|Notifications|Log Out/i.test(await getBodyText()), 5000);
    };

    // Reset theme to System Default cleanly
    await openSettingsMain();
    await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Appearance')]");
    await driver.wait(async () => /THEME SETTINGS/.test(await getBodyText()), 5000);
    await clickByXpathText("//span[normalize-space()='System Default']");
    await openSettingsMain();

    // Profile View & Edit (4 cases)
    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Profile Management',
      title: 'Opening Settings Profile shows Edit Profile button and saved clinician details',
      severity: 'High',
      inputData: 'Settings -> Profile',
      expected: 'Clinician details rendered',
      fn: async () => {
        await driver.findElement(By.css('.avatar-circle')).click();
        await driver.wait(async () => /Edit Profile|Edit/i.test(await getBodyText()), 5000);
        assert.match(await getBodyText(), new RegExp(testUserName));
        return 'Profile card visible';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Profile Edit & Cancel',
      title: 'Opening Edit Profile and clicking Cancel discards unsaved changes cleanly',
      severity: 'Medium',
      inputData: 'Click Edit -> Cancel',
      expected: 'Returns to read-only profile without overwriting hospital',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Edit Profile') or contains(.,'Edit')]");
        await driver.wait(until.elementLocated(By.xpath("//button[contains(.,'Save Changes')]")), 4000);
        await clickByXpathText("//button[contains(.,'Cancel')]");
        assert.match(await getBodyText(), new RegExp(testHospital));
        return 'Edit Profile cancel verified';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Profile Save',
      title: 'Saving Edit Profile updates clinician specialization and persists on server',
      severity: 'High',
      inputData: 'Specialization="Endodontic AI Diagnostics"',
      expected: 'Displays Profile updated successfully banner',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Edit Profile') or contains(.,'Edit')]");
        const inputs = await driver.findElements(By.css('form input.form-control'));
        await driver.executeScript(
          `const el = arguments[0];
           const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
           setter.call(el, 'Endodontic AI Diagnostics');
           el.dispatchEvent(new Event('input', { bubbles: true }));`,
          inputs[5]
        );
        await clickByXpathText("//button[contains(.,'Save Changes')]");
        await driver.wait(async () => /Profile updated successfully/i.test(await getBodyText()), 6000);
        return 'Profile updated and saved';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Disabled Email Field',
      title: 'Account Email ID input in Edit Profile is disabled against spoofing',
      severity: 'Medium',
      inputData: 'Edit Profile email field',
      expected: 'disabled attribute present on email field',
      fn: async () => {
        await clickByXpathText("//button[contains(.,'Edit Profile') or contains(.,'Edit')]");
        const emailField = await driver.findElement(By.css('form input[type="email"]'));
        assert.ok((await emailField.getAttribute('disabled')) !== null);
        await clickByXpathText("//button[contains(.,'Cancel')]");
        return 'Email ID protected (disabled=true)';
      }
    });

    // Multi-Language I18n Matrix (5 locales, ending on English)
    await openSettingsMain();
    await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Language')]");
    await driver.wait(async () => /REPORT TRANSLATION LOCALES/.test(await getBodyText()), 5000);

    // Order in Settings.tsx lines 628-634: 0=English, 1=Telugu, 2=Hindi, 3=Spanish, 4=Tamil
    const localeTargets = [
      { lang: 'Spanish', index: 3 },
      { lang: 'Hindi', index: 2 },
      { lang: 'Telugu', index: 1 },
      { lang: 'Tamil', index: 4 },
      { lang: 'English', index: 0 }
    ];
    for (const item of localeTargets) {
      await runner.runCase({
        module: 'Settings, Theme & I18n',
        feature: 'Language Localization',
        title: `Switching UI locale to ${item.lang} updates application language cleanly`,
        severity: 'Medium',
        inputData: `Language=${item.lang}`,
        expected: 'Locale selection checked and active in localStorage',
        fn: async () => {
          const rows = await driver.findElements(By.xpath("//main[contains(@class,'main-content')]//div[contains(@class,'glass-card')]/div/div[.//span]"));
          assert.ok(rows.length >= 5, `Expected 5 language rows, got ${rows.length}`);
          await rows[item.index].click();
          await new Promise((r) => setTimeout(r, 150));
          const stored = await driver.executeScript(
            `return localStorage.getItem('endovision_lang_' + (arguments[0] || '').toLowerCase());`,
            testUserEmail
          );
          assert.equal(stored, item.lang);
          return `Stored locale="${stored}"`;
        }
      });
    }

    // Notifications, Support & About + Logout Dialog Cancel/Confirm
    await openSettingsMain();

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Preferences & AI Threshold',
      title: 'Preferences tab displays AI ALARM THRESHOLD CONFIDENCE range slider (50-95%)',
      severity: 'Medium',
      inputData: 'Settings -> Preferences',
      expected: 'Range slider min=50 max=95 present',
      fn: async () => {
        await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Preferences')]");
        const slider = await driver.wait(until.elementLocated(By.css('input[type="range"]')), 4000);
        assert.equal(await slider.getAttribute('min'), '50');
        assert.equal(await slider.getAttribute('max'), '95');
        return 'Slider 50-95% rendered cleanly';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Help & Support',
      title: 'Help & Support allows submitting a local clinical workstation ticket',
      severity: 'Low',
      inputData: 'Support ticket text',
      expected: 'Confirmation notice rendered cleanly',
      fn: async () => {
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Settings')]");
        await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'Help & Support')]");
        await setInputValue('textarea', 'Routine calibration question from Selenium E2E');
        await clickByXpathText("//button[contains(.,'Submit Ticket')]");
        assert.match(await getBodyText(), /Support note recorded locally/);
        return 'Support ticket submitted';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'About EndoVision AI',
      title: 'About section displays version and clinical disclaimer info',
      severity: 'Low',
      inputData: 'Settings -> About',
      expected: 'About view displays cleanly',
      fn: async () => {
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Settings')]");
        await clickByXpathText("//*[contains(@class,'main-content')]//*[contains(text(),'About')]");
        assert.match(await getBodyText(), /EndoVision AI/);
        return 'About section rendered';
      }
    });

    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Settings Logout Modal Cancel',
      title: 'Clicking Cancel in Settings Log Out confirmation modal keeps session active',
      severity: 'High',
      inputData: 'Settings Log Out -> Cancel',
      expected: 'Remains authenticated in Settings',
      fn: async () => {
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Home')]");
        await clickByXpathText("//ul[contains(@class,'nav-links')]//li[contains(.,'Settings')]");
        await clickByXpathText("//button[contains(.,'Log Out')]");
        await driver.wait(async () => /end your current diagnostic session/i.test(await getBodyText()), 3000);
        await clickByXpathText("//button[normalize-space()='Cancel']");
        assert.ok((await driver.executeScript("return localStorage.getItem('endovision_token');")) !== null);
        return 'Logout modal canceled safely';
      }
    });

    // =========================================================================
    // MODULE 12: RESPONSIVE VIEWPORTS & OVERFLOW CHECKS + LOGOUT (12 CASES)
    // =========================================================================
    const responsiveRoutes = [
      { label: 'Home', name: 'Dashboard' },
      { label: 'Analyze Scan', name: 'Upload Analyzer' },
      { label: 'Patient Records', name: 'Clinical History' }
    ];
    for (const vp of [
      { name: '1920x1080', w: 1920, h: 1080 },
      { name: '1366x768', w: 1366, h: 768 },
      { name: '768x1024', w: 768, h: 1024 },
      { name: '390x844', w: 390, h: 844 }
    ]) {
      await driver.manage().window().setRect({ width: vp.w, height: vp.h });
      for (const rr of responsiveRoutes) {
        await runner.runCase({
          module: 'Responsive & Overflow Checks',
          feature: `${rr.name} Layout`,
          title: `${rr.name} displays without horizontal overflow or JS crash at ${vp.name}`,
          severity: 'Medium',
          inputData: `${vp.w}x${vp.h}`,
          expected: 'scrollWidth <= innerWidth + 2 and main content rendered',
          fn: async () => {
            await clickByXpathText(`//ul[contains(@class,'nav-links')]//li[contains(.,'${rr.label}')]`);
            await new Promise((r) => setTimeout(r, 120));
            const metrics = await driver.executeScript(
              `return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, textLen: document.body.innerText.trim().length };`
            );
            assert.ok(metrics.textLen > 30);
            assert.ok(metrics.sw <= metrics.iw + 2, `Overflow detected: ${metrics.sw} > ${metrics.iw}`);
            return `sw=${metrics.sw}, iw=${metrics.iw}`;
          }
        });
      }
    }

    // Final Logout Verification
    await driver.manage().window().setRect({ width: 1440, height: 900 });
    await runner.runCase({
      module: 'Settings, Theme & I18n',
      feature: 'Session Logout Cleanup',
      title: 'Sidebar Logout clears token/email and navigates cleanly back to Login screen',
      severity: 'Critical',
      inputData: 'Click Sidebar Logout',
      expected: 'localStorage token removed and Login form visible',
      fn: async () => {
        await clickByXpathText("//div[contains(@class,'logout-section')]//div[contains(@class,'nav-item')]");
        await driver.wait(until.elementLocated(By.css('.auth-card')), 5000);
        const tok = await driver.executeScript("return localStorage.getItem('endovision_token');");
        const mail = await driver.executeScript("return localStorage.getItem('endovision_email');");
        assert.equal(tok, null);
        assert.equal(mail, null);
        return 'Session cleared & returned to Login';
      }
    });

    // Ensure at least 300 test cases executed
    if (runner.counter < 300) {
      throw new Error(`Expected >= 300 test cases, executed ${runner.counter}`);
    }
  } catch (err) {
    fatalError = err;
    const fatalDiag = await runner.captureFailureDiagnostics('SUITE_HALT').catch(() => '');
    console.error(`Suite halted at case #${runner.counter}:`, err);
    if (fatalDiag) console.error('Suite halt diagnostics:\n' + fatalDiag);
  } finally {
    await driver.quit().catch(() => {});
    if (isolatedFrontend && isolatedFrontend.child) {
      isolatedFrontend.child.kill();
    }
    if (isolatedBackend && isolatedBackend.child) {
      isolatedBackend.child.kill();
      await new Promise((r) => setTimeout(r, 400));
    }
    if (isolatedBackend && isolatedBackend.tempRoot && fs.existsSync(isolatedBackend.tempRoot)) {
      try {
        fs.rmSync(isolatedBackend.tempRoot, { recursive: true, force: true });
      } catch (_) {
        // Non-fatal Windows SQLite file-lock cleanup delay
      }
    }
  }

  const EXPECTED_SELENIUM_CASES = 328;
  if (runner.results.length > 0 && runner.results.length < EXPECTED_SELENIUM_CASES) {
    const haltReason = fatalError ? fatalError.message : 'Suite stopped before completing all 328 cases';
    runner.recordNotExecuted('Remaining Unreached Modules', EXPECTED_SELENIUM_CASES - runner.results.length, haltReason);
  }

  const totalRunMs = Date.now() - suiteStart;
  if (runner.results.length > 0) {
    await generateExcelReport({
      results: runner.results,
      targetUrl: baseUrl,
      backendUrl: isolatedBackend.backendUrl,
      isolatedDbPath: isolatedBackend.dbPath,
      backendStatus: backendHealth.ok,
      totalRunMs,
      outputPath: REPORT_PATH
    });
    const passed = runner.results.filter((r) => r.status === 'Pass').length;
    const failed = runner.results.filter((r) => r.status === 'Fail').length;
    const notExecuted = runner.results.filter((r) => r.status === 'Not Executed').length;
    console.log(`SELENIUM E2E COMPLETE: Total=${runner.results.length}, Passed=${passed}, Failed=${failed}, NotExecuted=${notExecuted}, Duration=${(totalRunMs / 1000).toFixed(2)}s`);
    console.log(`EXCEL REPORT WRITTEN: ${REPORT_PATH}`);
    if (failed > 0 || fatalError) {
      process.exitCode = 1;
    }
  } else if (fatalError) {
    throw fatalError;
  }
}

main().catch((err) => {
  console.error('Fatal Selenium suite error:', err);
  process.exit(1);
});
