#!/usr/bin/env node
/**
 * EndoVision AI — Baseline Load Test Harness (100 Concurrent Virtual Users x 60s)
 *
 * Launches an isolated, ephemeral backend instance backed by os.tmpdir() SQLite & uploads
 * (never modifying production backend/endovision.db or backend/uploads/), pre-provisions
 * 100 virtual clinician accounts + sample scan records during setup, and runs 100 concurrent
 * virtual users continuously for 60 seconds across core API endpoints.
 *
 * Outputs:
 *   - load-tests/reports/baseline-load-results.json
 *   - load-tests/reports/baseline-load-report.md
 *   - load-tests/reports/baseline-load-report.xlsx
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');

function loadExcelJS() {
  const candidates = [
    path.join(ROOT_DIR, 'scripts', 'security', 'node_modules', 'exceljs'),
    path.join(ROOT_DIR, 'appium-tests', 'node_modules', 'exceljs'),
    path.join(ROOT_DIR, 'selenium-tests', 'node_modules', 'exceljs'),
    'exceljs'
  ];
  for (const c of candidates) {
    try { return require(c); } catch {}
  }
  return null;
}

function parseArgs(argv) {
  const args = {
    vus: 100,
    durationSec: 60,
    thinkMinMs: 150,
    thinkMaxMs: 350,
    target: null,
    outDir: path.join(__dirname, 'reports')
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--vus' && argv[i + 1]) args.vus = Math.max(1, Number(argv[++i]));
    else if (a === '--duration' && argv[i + 1]) args.durationSec = Math.max(5, Number(argv[++i]));
    else if (a === '--think-min' && argv[i + 1]) args.thinkMinMs = Math.max(0, Number(argv[++i]));
    else if (a === '--think-max' && argv[i + 1]) args.thinkMaxMs = Math.max(0, Number(argv[++i]));
    else if (a === '--target' && argv[i + 1]) args.target = argv[++i].replace(/\/+$/, '');
    else if (a === '--out-dir' && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
  }
  return args;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function createSampleGrayPng(w = 64, h = 64) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const raw = Buffer.alloc(h * (1 + w));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w)] = 0;
    raw.fill(140, y * (1 + w) + 1, (y + 1) * (1 + w));
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

function httpRequestTimed(agent, urlObj, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve) => {
    const startNs = process.hrtime.bigint();
    const opts = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + urlObj.search,
      method,
      headers,
      agent
    };
    const req = http.request(opts, (res) => {
      let bytes = 0;
      const chunks = [];
      res.on('data', (d) => {
        bytes += d.length;
        if (chunks.length < 32 && bytes < 65536) chunks.push(d);
      });
      res.on('end', () => {
        const ms = Number(process.hrtime.bigint() - startNs) / 1e6;
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 400,
          status: res.statusCode,
          ms,
          bytes,
          bodyText: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.setTimeout(15000, () => {
      req.destroy(new Error('Request timeout (15s)'));
    });
    req.on('error', (err) => {
      const ms = Number(process.hrtime.bigint() - startNs) / 1e6;
      resolve({ ok: false, status: 0, ms, bytes: 0, error: err.message });
    });
    if (body) req.write(body);
    req.end();
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const parsed = new URL(baseUrl);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await httpRequestTimed(undefined, parsed);
    if (r.status > 0 && r.status < 500) return true;
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error(`Backend did not become ready within ${timeoutMs}ms`);
}

function computeStats(samples) {
  if (samples.length === 0) {
    return { count: 0, avgMs: 0, minMs: 0, maxMs: 0, p50Ms: 0, p90Ms: 0, p95Ms: 0, p99Ms: 0 };
  }
  const sorted = Float64Array.from(samples).sort();
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) sum += sorted[i];
  const pct = (p) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
  };
  return {
    count: sorted.length,
    avgMs: Number((sum / sorted.length).toFixed(2)),
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    p50Ms: pct(0.50),
    p90Ms: pct(0.90),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99)
  };
}

function buildMultipartXray(pngBuf, patientId) {
  const boundary = `----LoadTest${crypto.randomBytes(6).toString('hex')}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="patientId"\r\n\r\n${patientId}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="patientName"\r\n\r\nLoadTest Patient ${patientId}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="xray"; filename="load_xray.png"\r\nContent-Type: image/png\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { boundary, body: Buffer.concat([head, pngBuf, tail]) };
}

async function seedVirtualUsers(baseUrl, vus, agent, isolatedDbPaths = null) {
  const parsedRoot = new URL(`${baseUrl}/`);
  const pngBuf = createSampleGrayPng();
  const contexts = [];

  for (let i = 0; i < vus; i++) {
    const email = `load_vu_${i}_${crypto.randomBytes(3).toString('hex')}@endovision.local`;
    const regUrl = new URL(`${baseUrl}/api/auth/register`);
    const regRes = await httpRequestTimed(agent, regUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'LoadTestPassword1!',
        name: `Clinician VU-${i + 1}`,
        hospital: 'EndoVision Performance Hospital'
      })
    });
    const regJson = JSON.parse(regRes.bodyText || '{}');
    if (!regJson.token) {
      throw new Error(`Setup failed registering VU ${i + 1}: HTTP ${regRes.status} ${regRes.bodyText}`);
    }
    contexts.push({
      vuId: i + 1,
      userId: regJson.userId,
      token: regJson.token,
      scanId: 1
    });
  }

  if (isolatedDbPaths) {
    // Seed 1 realistic radiograph + segmentation record per VU directly in temp SQLite DB
    // so pre-test setup is not bounded by uploadRateLimiter (max 60/15m per IP)
    const sampleFilename = 'load_sample_xray.png';
    const sampleOverlay = 'load_sample_xray_overlay.png';
    fs.writeFileSync(path.join(isolatedDbPaths.uploadsDir, sampleFilename), pngBuf);
    fs.writeFileSync(path.join(isolatedDbPaths.uploadsDir, sampleOverlay), pngBuf);

    const sqlite3 = require(path.join(ROOT_DIR, 'backend', 'node_modules', 'sqlite3'));
    const setupDb = new sqlite3.Database(isolatedDbPaths.dbFile);
    const expSegJson = JSON.stringify({
      model: 'UNet (Experimental)',
      target: 'Separated instrument segmentation',
      status: 'Experimental',
      overlayFilename: sampleOverlay,
      inputSize: 384,
      maskPixels: 0,
      maskCoveragePercent: 0,
      regionCount: 0,
      largestRegionPixels: 0,
      maxProbability: 0.15,
      meanMaskProbability: null,
      toothAxis: {
        status: 'Axis Extraction Unsuccessful',
        measuredAngleDeg: null,
        referenceAxis: 'Image vertical axis (uncalibrated)',
        isCalibrated: false,
        reason: 'Baseline load test sample'
      },
      imageQuality: {
        rating: 'Good',
        summary: 'Good — Sharpness 120.0, Contrast 45.0 (Balanced Exposure)',
        resolution: '64 × 64',
        width: 64,
        height: 64,
        laplacianVariance: 120.0,
        brightnessMean: 140.0,
        contrastStd: 45.0,
        underexposedPercent: 0.0,
        overexposedPercent: 0.0,
        dynamicRange: 180.0,
        exposureStatus: 'Balanced Exposure'
      },
      disclaimer: 'Baseline load test sample.'
    });

    await new Promise((resolve, reject) => {
      setupDb.serialize(() => {
        for (let i = 0; i < contexts.length; i++) {
          const ctx = contexts[i];
          setupDb.run(
            `INSERT INTO analyses (userId, patientId, patientName, age, gender, previousTreatments, toothInfo, isCorrect, badgeText, confidence, riskLevel, imageUrl, overlayUrl, maxProbability, diagnoses, experimentalSegmentation)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              ctx.userId,
              `LT-${1000 + i}`,
              `LoadTest Patient ${1000 + i}`,
              '34',
              'Female',
              'Primary RCT',
              'Pending Identification',
              0,
              'Clinical Diagnosis Pending',
              0,
              'Pending',
              `/uploads/${sampleFilename}`,
              `/uploads/${sampleOverlay}`,
              0.15,
              '[]',
              expSegJson
            ],
            function (err) {
              if (err) return reject(err);
              ctx.scanId = this.lastID;
            }
          );
        }
        setupDb.close((closeErr) => (closeErr ? reject(closeErr) : resolve()));
      });
    });
  } else {
    for (let i = 0; i < Math.min(vus, 50); i++) {
      const mp = buildMultipartXray(pngBuf, `LT-${1000 + i}`);
      const upUrl = new URL(`${baseUrl}/api/xray/upload`);
      const upRes = await httpRequestTimed(agent, upUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${contexts[i].token}`,
          'Content-Type': `multipart/form-data; boundary=${mp.boundary}`
        },
        body: mp.body
      });
      const upJson = JSON.parse(upRes.bodyText || '{}');
      if (upJson.id) contexts[i].scanId = upJson.id;
    }
  }

  // Warmup ping
  await httpRequestTimed(agent, parsedRoot);
  return contexts;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runLoadTest({ baseUrl, vus, durationSec, thinkMinMs, thinkMaxMs, contexts, agent }) {
  const endpointDefs = [
    { name: 'GET /api/auth/me', weight: 20, pathFn: () => '/api/auth/me', method: 'GET' },
    { name: 'GET /api/xray/history?limit=20&offset=0', weight: 25, pathFn: () => '/api/xray/history?limit=20&offset=0', method: 'GET' },
    { name: 'GET /api/notifications', weight: 15, pathFn: () => '/api/notifications', method: 'GET' },
    { name: 'GET /api/settings', weight: 15, pathFn: () => '/api/settings', method: 'GET' },
    { name: 'GET /api/xray/image/:id', weight: 15, pathFn: (ctx) => `/api/xray/image/${ctx.scanId}?variant=original`, method: 'GET' },
    { name: 'GET /api/xray/report/:id', weight: 5, pathFn: (ctx) => `/api/xray/report/${ctx.scanId}`, method: 'GET' },
    { name: 'GET /', weight: 5, pathFn: () => '/', method: 'GET', noAuth: true }
  ];

  // Expand weighted pool (total 100 slots)
  const pool = [];
  for (const ep of endpointDefs) {
    for (let w = 0; w < ep.weight; w++) pool.push(ep);
  }

  const allLatencies = [];
  const statusCounts = {};
  const perEndpoint = new Map();
  for (const ep of endpointDefs) {
    perEndpoint.set(ep.name, { latencies: [], ok: 0, failed: 0, bytes: 0 });
  }

  let totalErrors = 0;
  let totalBytes = 0;
  const startWall = Date.now();
  const endWall = startWall + durationSec * 1000;

  // Stagger VU start linearly across first 1000ms so sockets ramp cleanly
  const vuWorkers = contexts.map(async (ctx, idx) => {
    await sleep(Math.floor((idx / vus) * 1000));
    let cursor = idx % pool.length;

    while (Date.now() < endWall) {
      const ep = pool[cursor];
      cursor = (cursor + 7) % pool.length;
      const urlObj = new URL(`${baseUrl}${ep.pathFn(ctx)}`);
      const headers = ep.noAuth ? {} : { Authorization: `Bearer ${ctx.token}` };

      const res = await httpRequestTimed(agent, urlObj, { method: ep.method, headers });
      allLatencies.push(res.ms);
      totalBytes += res.bytes;

      const sKey = String(res.status);
      statusCounts[sKey] = (statusCounts[sKey] || 0) + 1;

      const epStat = perEndpoint.get(ep.name);
      epStat.latencies.push(res.ms);
      epStat.bytes += res.bytes;
      if (res.ok) epStat.ok++;
      else {
        epStat.failed++;
        totalErrors++;
      }

      if (thinkMaxMs > 0) {
        const delay = thinkMinMs + Math.floor(Math.random() * (thinkMaxMs - thinkMinMs + 1));
        if (Date.now() + delay < endWall) await sleep(delay);
        else break;
      }
    }
  });

  await Promise.all(vuWorkers);
  const actualDurationSec = Number(((Date.now() - startWall) / 1000).toFixed(2));
  const overall = computeStats(allLatencies);
  const rps = Number((overall.count / actualDurationSec).toFixed(2));
  const errorRatePct = overall.count > 0 ? Number(((totalErrors * 100) / overall.count).toFixed(3)) : 0;

  const endpointsReport = [];
  for (const [name, data] of perEndpoint.entries()) {
    const st = computeStats(data.latencies);
    endpointsReport.push({
      endpoint: name,
      requests: st.count,
      rps: Number((st.count / actualDurationSec).toFixed(2)),
      avgMs: st.avgMs,
      minMs: st.minMs,
      p50Ms: st.p50Ms,
      p95Ms: st.p95Ms,
      p99Ms: st.p99Ms,
      maxMs: st.maxMs,
      okCount: data.ok,
      failCount: data.failed,
      totalKB: Number((data.bytes / 1024).toFixed(1))
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    config: {
      virtualUsers: vus,
      targetDurationSec: durationSec,
      actualDurationSec,
      thinkTimeMsRange: `${thinkMinMs}-${thinkMaxMs}ms`
    },
    summary: {
      totalRequests: overall.count,
      requestsPerSecond: rps,
      avgResponseMs: overall.avgMs,
      minResponseMs: overall.minMs,
      p50ResponseMs: overall.p50Ms,
      p90ResponseMs: overall.p90Ms,
      p95ResponseMs: overall.p95Ms,
      p99ResponseMs: overall.p99Ms,
      maxResponseMs: overall.maxMs,
      successfulRequests: overall.count - totalErrors,
      failedRequests: totalErrors,
      errorRatePercent: errorRatePct,
      totalDataTransferredMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      statusCounts
    },
    endpoints: endpointsReport
  };
}

function buildMarkdownReport(results) {
  const s = results.summary;
  const c = results.config;
  let md = `# EndoVision AI — Baseline Load Test Report\n\n`;
  md += `**Generated:** ${results.generatedAt}  \n`;
  md += `**Concurrent Virtual Users:** ${c.virtualUsers} VUs  \n`;
  md += `**Test Duration:** ${c.actualDurationSec}s (target: ${c.targetDurationSec}s)  \n`;
  md += `**Think Time Pacing:** ${c.thinkTimeMsRange}  \n\n`;
  md += `## 1. Key Performance Metrics\n\n`;
  md += `| Metric | Observed Result |\n`;
  md += `| --- | --- |\n`;
  md += `| **Total Requests Sent** | **${s.totalRequests.toLocaleString()}** |\n`;
  md += `| **Throughput (Requests / sec)** | **${s.requestsPerSecond} req/sec** |\n`;
  md += `| **Average Response Time** | **${s.avgResponseMs} ms** |\n`;
  md += `| **Minimum Response Time** | **${s.minResponseMs} ms** |\n`;
  md += `| **Median Response Time (p50)** | ${s.p50ResponseMs} ms |\n`;
  md += `| **95th Percentile (p95)** | ${s.p95ResponseMs} ms |\n`;
  md += `| **99th Percentile (p99)** | ${s.p99ResponseMs} ms |\n`;
  md += `| **Maximum Response Time** | **${s.maxResponseMs} ms** |\n`;
  md += `| **Success / Error Rate** | ${s.successfulRequests.toLocaleString()} OK / ${s.failedRequests} Failed (${s.errorRatePercent}%) |\n`;
  md += `| **Total Data Transferred** | ${s.totalDataTransferredMB} MB |\n\n`;

  md += `## 2. HTTP Status Code Distribution\n\n`;
  md += `| HTTP Status | Count |\n`;
  md += `| --- | ---: |\n`;
  for (const [code, cnt] of Object.entries(s.statusCounts)) {
    md += `| \`${code}\` | ${cnt.toLocaleString()} |\n`;
  }
  md += `\n`;

  md += `## 3. Per-Endpoint Performance Breakdown\n\n`;
  md += `| Endpoint | Requests | RPS | Avg (ms) | Min (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Errors |\n`;
  md += `| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const ep of results.endpoints) {
    md += `| \`${ep.endpoint}\` | ${ep.requests.toLocaleString()} | ${ep.rps} | ${ep.avgMs} | ${ep.minMs} | ${ep.p50Ms} | ${ep.p95Ms} | ${ep.p99Ms} | ${ep.maxMs} | ${ep.failCount} |\n`;
  }
  md += `\n`;

  md += `## 4. Assessment Notes\n\n`;
  md += `- Executed against an isolated Express + SQLite backend instance backed by temporary \`os.tmpdir()\` storage so production records (\`backend/endovision.db\`) remained untouched.\n`;
  md += `- Baseline measures authenticated clinician read/render concurrency across profile lookup, clinical history pagination, notifications, settings, binary radiograph streaming, and diagnostic HTML report rendering.\n`;
  return md;
}

async function writeExcelReport(results, xlsxPath) {
  const ExcelJS = loadExcelJS();
  if (!ExcelJS) return false;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EndoVision AI Load Test Suite';

  const s1 = wb.addWorksheet('Summary');
  s1.columns = [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Value', key: 'value', width: 26 },
    { header: 'Notes', key: 'notes', width: 52 }
  ];
  s1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  const s = results.summary;
  const c = results.config;
  [
    { metric: 'Virtual Users (Concurrent)', value: c.virtualUsers, notes: 'Simulated concurrent clinicians' },
    { metric: 'Duration (Seconds)', value: c.actualDurationSec, notes: `Target: ${c.targetDurationSec}s` },
    { metric: 'Total Requests Completed', value: s.totalRequests, notes: `${s.successfulRequests} succeeded, ${s.failedRequests} failed` },
    { metric: 'Throughput (RPS)', value: `${s.requestsPerSecond} req/sec`, notes: 'Requests handled per second' },
    { metric: 'Average Response Time', value: `${s.avgResponseMs} ms`, notes: 'Mean latency across all requests' },
    { metric: 'Minimum Response Time', value: `${s.minResponseMs} ms`, notes: 'Fastest response observed' },
    { metric: 'Median Response Time (p50)', value: `${s.p50ResponseMs} ms`, notes: '50% of requests completed at or below this latency' },
    { metric: '95th Percentile (p95)', value: `${s.p95ResponseMs} ms`, notes: '95% of requests completed at or below this latency' },
    { metric: '99th Percentile (p99)', value: `${s.p99ResponseMs} ms`, notes: '99% of requests completed at or below this latency' },
    { metric: 'Maximum Response Time', value: `${s.maxResponseMs} ms`, notes: 'Slowest response observed' },
    { metric: 'Error Rate (%)', value: `${s.errorRatePercent}%`, notes: JSON.stringify(s.statusCounts) }
  ].forEach((r) => s1.addRow(r));

  const s2 = wb.addWorksheet('Per-Endpoint Breakdown');
  s2.columns = [
    { header: 'Endpoint', key: 'endpoint', width: 36 },
    { header: 'Requests', key: 'requests', width: 12 },
    { header: 'RPS', key: 'rps', width: 10 },
    { header: 'Avg (ms)', key: 'avgMs', width: 12 },
    { header: 'Min (ms)', key: 'minMs', width: 12 },
    { header: 'p50 (ms)', key: 'p50Ms', width: 12 },
    { header: 'p95 (ms)', key: 'p95Ms', width: 12 },
    { header: 'p99 (ms)', key: 'p99Ms', width: 12 },
    { header: 'Max (ms)', key: 'maxMs', width: 12 },
    { header: 'Errors', key: 'failCount', width: 10 }
  ];
  s2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  for (const ep of results.endpoints) s2.addRow(ep);

  fs.mkdirSync(path.dirname(xlsxPath), { recursive: true });
  await wb.xlsx.writeFile(xlsxPath);
  return true;
}

async function main() {
  const args = parseArgs(process.argv);
  const agent = new http.Agent({ keepAlive: true, maxSockets: args.vus + 64 });
  let childProc = null;
  let tmpDir = null;
  let baseUrl = args.target;

  try {
    let isolatedDbPaths = null;
    if (!baseUrl) {
      const port = await getFreePort();
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'endovision-load-'));
      const dbFile = path.join(tmpDir, 'loadtest.db');
      const uploadsDir = path.join(tmpDir, 'uploads');
      fs.mkdirSync(uploadsDir, { recursive: true });
      isolatedDbPaths = { dbFile, uploadsDir };

      const env = {
        ...process.env,
        PORT: String(port),
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
        ENDOVISION_DB_PATH: dbFile,
        ENDOVISION_UPLOADS_DIR: uploadsDir,
        SMTP_HOST: '',
        // Use fast mock ML script during setup scan seeding so seeding 100 VUs finishes in ~2s
        PYTHON_BIN: process.execPath,
        ML_SCRIPT_PATH: path.join(__dirname, 'mock-ml-helper.cjs'),
        ML_TIMEOUT_MS: '5000'
      };

      const mockMlHelper = path.join(__dirname, 'mock-ml-helper.cjs');
      fs.writeFileSync(
        mockMlHelper,
        `const fs=require('fs'),path=require('path'); const img=process.argv[2]; const ov=path.basename(img,path.extname(img))+'_overlay.png'; fs.copyFileSync(img,path.join(path.dirname(img),ov)); console.log(JSON.stringify({overlayFilename:ov,maxProbability:0.15,experimentalSegmentation:{model:'UNet (Experimental)',target:'Separated instrument segmentation',status:'Experimental',overlayFilename:ov,inputSize:384,maskPixels:0,maskCoveragePercent:0,regionCount:0,largestRegionPixels:0,maxProbability:0.15,meanMaskProbability:null,toothAxis:{status:'Axis Extraction Unsuccessful',measuredAngleDeg:null,referenceAxis:'Image vertical axis (uncalibrated)',isCalibrated:false,reason:'Baseline load test sample'},disclaimer:'Baseline load sample'},isCorrect:0,badgeText:'Clinical Diagnosis Pending',riskLevel:'Pending',confidence:null,toothInfo:'Pending Identification',diagnoses:[]}));\n`
      );

      let serverLogs = '';
      childProc = spawn(process.execPath, [path.join(ROOT_DIR, 'backend', 'server.js')], {
        cwd: path.join(ROOT_DIR, 'backend'),
        env,
        stdio: 'pipe'
      });
      childProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
      childProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

      baseUrl = `http://127.0.0.1:${port}`;
      try {
        await waitForServer(baseUrl, 15000);
      } catch (e) {
        throw new Error(`${e.message}\nServer logs:\n${serverLogs}`);
      }
    }

    console.log(`[1/3] Seeding ${args.vus} virtual clinician accounts & sample scans on ${baseUrl}...`);
    const contexts = await seedVirtualUsers(baseUrl, args.vus, agent, isolatedDbPaths);

    console.log(`[2/3] Running ${args.vus} concurrent virtual users continuously for ${args.durationSec}s...`);
    const results = await runLoadTest({
      baseUrl,
      vus: args.vus,
      durationSec: args.durationSec,
      thinkMinMs: args.thinkMinMs,
      thinkMaxMs: args.thinkMaxMs,
      contexts,
      agent
    });

    fs.mkdirSync(args.outDir, { recursive: true });
    fs.writeFileSync(path.join(args.outDir, 'baseline-load-results.json'), JSON.stringify(results, null, 2));
    fs.writeFileSync(path.join(args.outDir, 'baseline-load-report.md'), buildMarkdownReport(results));
    await writeExcelReport(results, path.join(args.outDir, 'baseline-load-report.xlsx'));

    console.log(`[3/3] Completed. Summary:`);
    console.log(JSON.stringify(results.summary, null, 2));
  } finally {
    agent.destroy();
    if (childProc) {
      try { childProc.kill(); } catch {}
    }
    try { fs.unlinkSync(path.join(__dirname, 'mock-ml-helper.cjs')); } catch {}
    if (tmpDir) {
      await new Promise((r) => setTimeout(r, 300));
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Load test failed:', err);
    process.exit(1);
  });
}
