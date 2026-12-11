const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable, PassThrough } = require('node:stream');
const EventEmitter = require('node:events');
const express = require('express');
const Jimp = require('jimp');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'endovision-test-'));
const dbFile = path.join(tmpRoot, 'test.db');
const uploadsDir = path.join(tmpRoot, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

process.env.ENDOVISION_DB_PATH = dbFile;
process.env.ENDOVISION_UPLOADS_DIR = uploadsDir;
process.env.JWT_SECRET = 'test_jwt_secret';
process.env.SMTP_HOST = '';

const db = require('../db');

function loadRoutesWithEnv(overrides) {
  Object.assign(process.env, overrides);
  delete require.cache[require.resolve('../routes')];
  const routes = require('../routes');
  const app = express();
  app.use(express.json());
  app.use('/api', routes);
  return app;
}

function invokeApp(app, { method = 'GET', url, headers = {}, bodyBuffer = null }) {
  return new Promise((resolve, reject) => {
    const req = new Readable({
      read() {
        if (bodyBuffer) {
          this.push(bodyBuffer);
        }
        this.push(null);
      }
    });
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {};
    for (const [k, v] of Object.entries(headers)) {
      req.headers[k.toLowerCase()] = v;
    }
    if (bodyBuffer && !req.headers['content-length']) {
      req.headers['content-length'] = String(bodyBuffer.length);
    }
    const dummySocket = new PassThrough();
    dummySocket.remoteAddress = '127.0.0.1';
    req.connection = dummySocket;
    req.socket = dummySocket;

    const res = new EventEmitter();
    const chunks = [];
    const resHeaders = {};
    res.statusCode = 200;
    res.locals = {};
    res.headersSent = false;
    res.writable = true;
    res.writableEnded = false;
    res.finished = false;
    res.cork = () => {};
    res.uncork = () => {};
    res.destroy = () => {};

    res.setHeader = (k, v) => {
      resHeaders[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete resHeaders[k.toLowerCase()];
    };
    res.getHeaders = () => ({ ...resHeaders });
    res.writeHead = (code, hdrs = {}) => {
      res.statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        resHeaders[k.toLowerCase()] = v;
      }
      return res;
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (obj) => {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
    };
    res.send = (payload) => {
      if (typeof payload === 'object' && !Buffer.isBuffer(payload)) {
        return res.json(payload);
      }
      if (!resHeaders['content-type']) {
        res.setHeader('content-type', 'text/html; charset=utf-8');
      }
      res.end(payload);
    };
    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8'));
      }
      if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      return true;
    };
    res.end = (chunk, encoding, cb) => {
      if (res.headersSent) return res;
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8'));
      }
      res.headersSent = true;
      res.writableEnded = true;
      res.finished = true;
      res.emit('finish');
      res.emit('close');
      if (typeof chunk === 'function') chunk();
      else if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      const buf = Buffer.concat(chunks);
      const text = buf.toString('utf8');
      resolve({
        status: res.statusCode,
        headers: resHeaders,
        buffer: async () => buf,
        text: async () => text,
        json: async () => JSON.parse(text)
      });
      return res;
    };

    try {
      app(req, res, (err) => {
        if (err) {
          reject(err);
        } else if (!res.headersSent) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'Not found' }));
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function createPngBuffer(width, height, r, g, b) {
  const img = await new Jimp(width, height, Jimp.rgbaToInt(r, g, b, 255));
  return img.getBufferAsync(Jimp.MIME_PNG);
}

async function uploadBuffer(app, token, buffer, filename, fields = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, String(v));
  }
  form.append('xray', new Blob([buffer], { type: 'image/png' }), filename);
  const encoded = new Request('http://localhost/upload', { method: 'POST', body: form });
  const arrayBuf = await encoded.arrayBuffer();
  const headers = {
    'content-type': encoded.headers.get('content-type')
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  return invokeApp(app, {
    method: 'POST',
    url: '/api/xray/upload',
    headers,
    bodyBuffer: Buffer.from(arrayBuf)
  });
}

async function waitForDbReady() {
  for (let i = 0; i < 30; i++) {
    const ok = await new Promise((resolve) => {
      db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='analyses'", [], (err, row) => {
        resolve(!err && !!row);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Timed out waiting for SQLite schema initialization');
}

let authToken = '';
let registeredUserId = 0;

test.before(async () => {
  await waitForDbReady();
  const app = loadRoutesWithEnv({});
  const body = JSON.stringify({
    name: 'Dr. Test Clinician',
    email: 'clinician.test@endovision.ai',
    password: 'Password123!'
  });
  const res = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/register',
    headers: { 'content-type': 'application/json' },
    bodyBuffer: Buffer.from(body)
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  authToken = data.token;
  registeredUserId = data.userId;
  assert.ok(authToken);
  assert.ok(registeredUserId > 0);
});

test.after(() => new Promise((resolve) => {
  db.close(() => {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch (_) {}
    resolve();
  });
}));

test('1. Protected endpoints reject missing and invalid JWT tokens (no user fallback)', async () => {
  const app = loadRoutesWithEnv({});
  const endpoints = [
    { method: 'GET', path: '/api/auth/me' },
    { method: 'GET', path: '/api/xray/history' },
    { method: 'GET', path: '/api/xray/report/1' },
    { method: 'POST', path: '/api/xray/upload' }
  ];

  for (const ep of endpoints) {
    const noAuthRes = await invokeApp(app, { method: ep.method, url: ep.path });
    assert.equal(noAuthRes.status, 401, `${ep.method} ${ep.path} must return 401 without token`);

    const badAuthRes = await invokeApp(app, {
      method: ep.method,
      url: ep.path,
      headers: { authorization: 'Bearer invalid.jwt.token' }
    });
    assert.equal(badAuthRes.status, 403, `${ep.method} ${ep.path} must return 403 for invalid token`);
  }
});

test('2. Corrupted and non-xray color uploads return 400 and delete uploaded files', async () => {
  const app = loadRoutesWithEnv({});
  const beforeFiles = fs.readdirSync(uploadsDir);

  const corruptRes = await uploadBuffer(
    app,
    authToken,
    Buffer.from('not-a-valid-image-payload'),
    'corrupt.png',
    { patientId: 'P-CORRUPT' }
  );
  assert.equal(corruptRes.status, 400);
  assert.deepEqual(fs.readdirSync(uploadsDir), beforeFiles, 'Corrupt upload must be deleted');

  const colorBuf = await createPngBuffer(32, 32, 230, 40, 40);
  const colorRes = await uploadBuffer(app, authToken, colorBuf, 'selfie.png', {
    patientId: 'P-COLOR'
  });
  assert.equal(colorRes.status, 400);
  assert.deepEqual(fs.readdirSync(uploadsDir), beforeFiles, 'Color non-xray upload must be deleted');
});

test('3. Python spawn failure stores and returns Analysis Failed without fake results or rewrites', async () => {
  const app = loadRoutesWithEnv({
    PYTHON_BIN: 'nonexistent-python-executable-for-test'
  });
  const xrayBuf = await createPngBuffer(32, 32, 128, 128, 128);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'valid_gray.png', {
    patientId: 'P-SPAWN-ERR',
    patientName: 'Test SpawnFail',
    toothInfo: 'Auto-identified from X-ray'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();

  assert.equal(uploaded.badgeText, 'Analysis Failed');
  assert.equal(uploaded.riskLevel, 'Pending');
  assert.equal(uploaded.confidence, null);
  assert.equal(uploaded.isCorrect, 0);
  assert.equal(uploaded.toothInfo, 'Pending Identification');
  assert.equal(uploaded.diagnoses[0].status, 'Analysis Failed');

  const histRes = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history',
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(histRes.status, 200);
  const history = await histRes.json();
  const saved = history.find((item) => item.id === uploaded.id);
  assert.ok(saved);
  assert.equal(saved.badgeText, 'Analysis Failed');
  assert.equal(saved.riskLevel, 'Pending');
  assert.equal(saved.confidence, null);
  assert.notEqual(saved.confidence, 86.4);
  assert.notEqual(saved.badgeText, 'Underfilling Risk');

  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${uploaded.id}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.match(html, /Inference Failed/);
  assert.match(html, /Analysis Failed/);
  assert.doesNotMatch(html, /Overall Risk Assessment|Incomplete Assessment|Assessment Unavailable/);
  assert.doesNotMatch(html, /Pending Identification/);
  assert.doesNotMatch(html, /Diagnostic Quality/);
  assert.doesNotMatch(html, /DENTAL STRUCTURAL ANALYSIS/);
  assert.doesNotMatch(html, /ROOT & CANAL GEOMETRY METRICS/);
  assert.doesNotMatch(html, /ML pending/);
  assert.doesNotMatch(html, /86\.4%/);
  assert.doesNotMatch(html, /42°/);
  assert.doesNotMatch(html, /21\.0 mm/);
  assert.doesNotMatch(html, /1\.8 mm/);
  assert.doesNotMatch(html, /Underfilling Risk/);
});

test('4. Python timeout kills process and records Analysis Failed cleanly', async () => {
  const hangingScript = path.join(tmpRoot, 'hang.js');
  fs.writeFileSync(hangingScript, 'setTimeout(() => {}, 10000);\n');

  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_SCRIPT_PATH: hangingScript,
    ML_TIMEOUT_MS: '150'
  });
  const xrayBuf = await createPngBuffer(32, 32, 100, 100, 100);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'timeout_gray.png', {
    patientId: 'P-TIMEOUT',
    toothInfo: 'Tooth #30'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();
  assert.equal(uploaded.badgeText, 'Analysis Failed');
  assert.equal(uploaded.riskLevel, 'Pending');
  assert.equal(uploaded.confidence, null);
  assert.equal(uploaded.toothInfo, 'Tooth #30');
  assert.match(uploaded.diagnoses[0].details, /timed out/i);
});

test('5. Existing valid records are preserved intact and missing image never leaks another upload', async () => {
  const validDiagnoses = JSON.stringify([
    { finding: 'Obturation density', status: 'Optimal', details: 'Homogeneous fill recorded.' }
  ]);
  const insertedId = await new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO analyses (userId, patientId, patientName, age, gender, previousTreatments, toothInfo, isCorrect, badgeText, confidence, riskLevel, imageUrl, diagnoses)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        registeredUserId,
        'P-VALID',
        'Valid Patient',
        '34',
        'Female',
        'Primary RCT',
        'Tooth #14',
        1,
        'AI Validated',
        94.2,
        'Low',
        '/uploads/missing_file_on_purpose.png',
        validDiagnoses
      ],
      function (err) {
        if (err) reject(err);
        else resolve(this.lastID);
      }
    );
  });

  const app = loadRoutesWithEnv({});
  const histRes = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history',
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(histRes.status, 200);
  const history = await histRes.json();
  const record = history.find((item) => item.id === insertedId);
  assert.ok(record);
  assert.equal(record.riskLevel, 'Low');
  assert.equal(record.confidence, 94.2);
  assert.equal(record.badgeText, 'AI Validated');
  assert.equal(record.toothInfo, 'Tooth #14');
  assert.equal(record.isCorrect, true);
  assert.ok(record.imageUrl.startsWith('data:image/svg+xml'), 'Missing image must return SVG placeholder, not another upload');

  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${insertedId}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.match(html, /94\.2% Confidence/);
  assert.match(html, /Tooth #14/);
  assert.doesNotMatch(html, /DENTAL STRUCTURAL ANALYSIS/);
  assert.doesNotMatch(html, /ROOT & CANAL GEOMETRY METRICS/);
  assert.doesNotMatch(html, /ML pending/);
  assert.doesNotMatch(html, /21\.5 mm/);
  assert.doesNotMatch(html, /11°/);
});

test('6. .env loads configured PYTHON_BIN and /api/health/python reports unhealthy runtime safely', async () => {
  delete process.env.PYTHON_BIN;
  delete process.env.ML_SCRIPT_PATH;
  delete process.env.ML_TIMEOUT_MS;
  delete require.cache[require.resolve('../routes')];
  const freshRoutes = require('../routes');

  assert.equal(
    freshRoutes.resolvePythonBin(),
    'C:\\Users\\MAHI\\AndroidStudioProjects\\EndoVisionAI\\backend\\ml\\venv\\Scripts\\python.exe'
  );
  assert.equal(freshRoutes.getMlTimeoutMs(), 120000);
  process.env.ML_TIMEOUT_MS = '45000';
  assert.equal(freshRoutes.getMlTimeoutMs(), 45000);
  delete process.env.ML_TIMEOUT_MS;

  const app = loadRoutesWithEnv({
    PYTHON_BIN: 'nonexistent-python-executable-for-health-test'
  });
  const healthRes = await invokeApp(app, {
    method: 'GET',
    url: '/api/health/python'
  });
  assert.equal(healthRes.status, 503);
  const health = await healthRes.json();
  assert.equal(health.ok, false);
  assert.equal(health.status, 'unavailable');
  assert.ok(typeof health.error === 'string' && health.error.length > 0);
});

test('7. Experimental segmentation persists overlayUrl/maxProbability and stays separate from clinical findings', async () => {
  const segScript = path.join(tmpRoot, 'mock_unet.js');
  fs.writeFileSync(
    segScript,
    `
const fs = require('fs');
const path = require('path');
const imgPath = process.argv[2];
const overlayName = path.basename(imgPath, path.extname(imgPath)) + '_overlay.png';
const overlayPath = path.join(path.dirname(imgPath), overlayName);
fs.copyFileSync(imgPath, overlayPath);
console.log(JSON.stringify({
  overlayFilename: overlayName,
  maxProbability: 0.9595,
  experimentalSegmentation: {
    model: 'UNet (Experimental)',
    target: 'Separated instrument segmentation',
    status: 'Experimental',
    overlayFilename: overlayName,
    inputSize: 384,
    maskPixels: 152,
    maskCoveragePercent: 0.1031,
    regionCount: 1,
    largestRegionPixels: 152,
    maxProbability: 0.9595,
    meanMaskProbability: 0.8123,
    toothAxis: {
      status: 'Experimental Axis Measured',
      measuredAngleDeg: 16.17,
      referenceAxis: 'Image vertical axis (uncalibrated)',
      isCalibrated: false,
      reason: null
    },
    disclaimer: 'Experimental pixel segmentation output. Not diagnostic confidence.'
  },
  isCorrect: 0,
  badgeText: 'Clinical Diagnosis Pending',
  riskLevel: 'Pending',
  confidence: null,
  toothInfo: 'Pending Identification',
  diagnoses: []
}));
`
  );

  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_SCRIPT_PATH: segScript,
    ML_TIMEOUT_MS: '5000'
  });

  const xrayBuf = await createPngBuffer(32, 32, 120, 120, 120);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'seg_case.png', {
    patientId: 'P-SEG',
    patientName: 'Seg Patient'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();
  assert.equal(uploaded.badgeText, 'Clinical Diagnosis Pending');
  assert.equal(uploaded.riskLevel, 'Pending');
  assert.equal(uploaded.confidence, null);
  assert.equal(uploaded.maxProbability, 0.9595);
  assert.match(uploaded.overlayUrl || '', /^\/api\/xray\/image\/\d+\?variant=overlay$/);
  assert.match(uploaded.imageUrl || '', /^\/api\/xray\/image\/\d+\?variant=original$/);
  assert.deepEqual(uploaded.diagnoses, []);
  assert.equal(uploaded.experimentalSegmentation.maskPixels, 152);
  assert.equal(uploaded.experimentalSegmentation.overlayUrl, undefined);

  // Verify persistence across /history after reload without embedding Base64 blobs
  const histRes = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history',
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(histRes.status, 200);
  const histRawText = await histRes.text();
  assert.equal(histRawText.includes('data:image/png;base64,'), false);
  const history = JSON.parse(histRawText);
  const saved = history.find((item) => item.id === uploaded.id);
  assert.ok(saved);
  assert.equal(saved.confidence, null);
  assert.equal(saved.maxProbability, 0.9595);
  assert.match(saved.overlayUrl || '', /^\/api\/xray\/image\/\d+\?variant=overlay$/);
  assert.match(saved.imageUrl || '', /^\/api\/xray\/image\/\d+\?variant=original$/);
  assert.deepEqual(saved.diagnoses, []);

  // Verify printable HTML report separates experimental U-Net from clinical findings
  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${uploaded.id}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.match(html, /AI Analysis Complete \(Experimental\)/);
  assert.doesNotMatch(html, /Experimental Segmentation Complete/);
  assert.doesNotMatch(html, /Image Quality.*Not Assessed/s);
  assert.match(html, /Image Quality.*32 × 32/s);
  assert.match(html, /Image Quality Rating:/);
  assert.match(html, /Sharpness \/ Brightness \/ Contrast:/);
  assert.match(html, /CLINICAL RISK ASSESSMENT/);
  assert.match(html, /Overall Risk Assessment/);
  assert.match(html, /Potential Risk Detected/);
  assert.match(html, /Potential Instrument Separation/);
  assert.match(html, /Experimental Orientation: 16\.17°/);
  assert.match(html, /Highlighted Region Detected/);
  assert.match(html, /Experimental Potential Instrument Separation • Regions: 1 • Largest: 152 px • Max prob: 95\.95% • Mean: 81\.23%/);
  assert.match(html, /Highlighted Region Requires Review/);
  assert.match(html, /Mask: 152 px • Coverage: 0\.10% • Largest: 152 px/);
  assert.match(html, /AI-assisted experimental findings — clinical verification required\./);
  assert.doesNotMatch(html, /Clinical Limitations Disclaimer/);
  assert.doesNotMatch(html, /Incomplete Assessment|Assessment Unavailable/);
  assert.match(html, /Original Dental X-Ray/);
  assert.match(html, /Red Segmentation Highlight Overlay \(Experimental\)/);
  assert.match(html, /EXPERIMENTAL AI SEGMENTATION/);
  assert.match(html, /AI Pipeline Status:.*AI Analysis Complete \(Experimental\)/s);
  assert.match(html, /Segmentation Model:.*UNet \(Experimental\)/s);
  assert.match(html, /Segmentation Target:.*Separated instrument segmentation/s);
  assert.match(html, /Maximum Pixel Prediction Probability:.*95\.95%/s);
  assert.match(html, /Segmented Mask Pixel Count:.*152 pixels/s);
  assert.match(html, /Model Input Resolution:.*384 × 384/s);
  assert.match(html, /Overall Risk Status:.*Potential Risk Detected/s);
  assert.match(html, /Identified Finding/);
  assert.match(html, /Targeted endodontic review of the highlighted region recommended \(mask: 152 px, 1 region\)\./);
  assert.doesNotMatch(html, /Important Notice:/);
  assert.doesNotMatch(html, /Pending Identification/);
  assert.doesNotMatch(html, /Diagnostic Quality/);
  assert.doesNotMatch(html, /DENTAL STRUCTURAL ANALYSIS/);
  assert.doesNotMatch(html, /ROOT & CANAL GEOMETRY METRICS/);
  assert.doesNotMatch(html, /ML pending/);
  assert.doesNotMatch(html, /pending segmentation models/);
  assert.doesNotMatch(html, /DIAGNOSIS PENDINGClinical Confidence/);
  assert.doesNotMatch(html, />0% Confidence</);
  assert.doesNotMatch(html, /Experimental Instrument Segmentation/);

  // Verify legacy DB row containing Experimental Instrument Segmentation in diagnoses is cleanly separated
  const legacyImgName = 'legacy_461.png';
  const legacyOverlayName = 'legacy_461_overlay.png';
  fs.writeFileSync(path.join(uploadsDir, legacyImgName), xrayBuf);
  fs.writeFileSync(path.join(uploadsDir, legacyOverlayName), xrayBuf);

  const legacyId = await new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO analyses (userId, patientId, toothInfo, isCorrect, badgeText, confidence, riskLevel, imageUrl, diagnoses)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        registeredUserId,
        'P-LEGACY',
        'Pending Identification',
        0,
        'Experimental Instrument Segmentation',
        0,
        'Pending',
        `/uploads/${legacyImgName}`,
        JSON.stringify([
          {
            finding: 'Separated instrument segmentation',
            status: 'Experimental',
            details: 'U-Net generated an experimental segmentation mask at 384x384 resolution. Predicted mask pixels: 152. Maximum pixel probability: 0.9595.'
          }
        ])
      ],
      function (err) {
        if (err) reject(err);
        else resolve(this.lastID);
      }
    );
  });

  const histRes2 = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history',
    headers: { authorization: `Bearer ${authToken}` }
  });
  const history2 = await histRes2.json();
  const legacyItem = history2.find((item) => item.id === legacyId);
  assert.ok(legacyItem);
  assert.equal(legacyItem.confidence, null);
  assert.equal(legacyItem.badgeText, 'Clinical Diagnosis Pending');
  assert.deepEqual(legacyItem.diagnoses, []);
  assert.equal(legacyItem.maxProbability, 0.9595);
  assert.match(legacyItem.overlayUrl || '', /^\/api\/xray\/image\/\d+\?variant=overlay$/);
  assert.match(legacyItem.imageUrl || '', /^\/api\/xray\/image\/\d+\?variant=original$/);
  assert.ok(legacyItem.imageQuality);
  assert.equal(legacyItem.imageQuality.resolution, '32 × 32');
  assert.equal(typeof legacyItem.imageQuality.laplacianVariance, 'number');

  // Legacy report renders cleanly even without supplementary PCA / regionCount metrics
  const legacyReportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${legacyId}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(legacyReportRes.status, 200);
  const legacyHtml = await legacyReportRes.text();
  assert.match(legacyHtml, /Potential Risk Detected/);
  assert.match(legacyHtml, /Potential Instrument Separation/);
  assert.match(legacyHtml, /Axis Extraction Unsuccessful/);
  assert.match(legacyHtml, /Highlighted Region Detected/);
  assert.match(legacyHtml, /Highlighted Region Requires Review/);
  assert.doesNotMatch(legacyHtml, /Incomplete Assessment|Assessment Unavailable/);
});

test('8. Empty-mask and unsuccessful PCA axis render clean experimental findings', async () => {
  const emptyScript = path.join(tmpRoot, 'mock_empty_unet.js');
  fs.writeFileSync(
    emptyScript,
    `
const fs = require('fs');
const path = require('path');
const imgPath = process.argv[2];
const overlayName = path.basename(imgPath, path.extname(imgPath)) + '_overlay.png';
fs.copyFileSync(imgPath, path.join(path.dirname(imgPath), overlayName));
console.log(JSON.stringify({
  overlayFilename: overlayName,
  maxProbability: 0.3125,
  experimentalSegmentation: {
    model: 'UNet (Experimental)',
    target: 'Separated instrument segmentation',
    status: 'Experimental',
    overlayFilename: overlayName,
    inputSize: 384,
    maskPixels: 0,
    maskCoveragePercent: 0.0,
    regionCount: 0,
    largestRegionPixels: 0,
    maxProbability: 0.3125,
    meanMaskProbability: null,
    toothAxis: {
      status: 'Axis Extraction Unsuccessful',
      measuredAngleDeg: null,
      referenceAxis: 'Image vertical axis (uncalibrated)',
      isCalibrated: false,
      reason: 'Insufficient radiographic contrast to isolate a tooth structure.'
    },
    disclaimer: 'Empty mask test.'
  },
  isCorrect: 0,
  badgeText: 'Clinical Diagnosis Pending',
  riskLevel: 'Pending',
  confidence: null,
  toothInfo: 'Pending Identification',
  diagnoses: []
}));
`
  );

  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_SCRIPT_PATH: emptyScript,
    ML_TIMEOUT_MS: '5000'
  });
  const xrayBuf = await createPngBuffer(32, 32, 120, 120, 120);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'empty_case.png', {
    patientId: 'P-EMPTY'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();
  assert.equal(uploaded.experimentalSegmentation.maskPixels, 0);
  assert.equal(uploaded.experimentalSegmentation.meanMaskProbability, null);

  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${uploaded.id}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.match(html, /Overall Risk Assessment/);
  assert.match(html, /No Risk Signal Detected by Current Model/);
  assert.match(html, /Overall Risk Status:.*No Risk Signal Detected by Current Model/s);
  assert.match(html, /Identified Finding/);
  assert.match(html, /No Separated Instrument Detected/);
  assert.match(html, /Manual clinical and radiographic review required/);
  assert.doesNotMatch(html, /Important Notice:/);
  assert.match(html, /Axis Extraction Unsuccessful/);
  assert.match(html, /Insufficient radiographic contrast/);
  assert.match(html, /No Highlighted Region Detected/);
  assert.match(html, /Manual Radiographic Review Required/);
  assert.match(html, /31\.25%/);
  assert.doesNotMatch(html, /Incomplete Assessment|Assessment Unavailable/);
});

test('9. Backend retries failed inference once and preserves U-Net risk when PCA fails', async () => {
  const retryCounterFile = path.join(tmpRoot, 'retry_count.txt');
  const flakyScript = path.join(tmpRoot, 'mock_flaky_unet.js');
  fs.writeFileSync(
    flakyScript,
    `
const fs = require('fs');
const path = require('path');
const counterFile = ${JSON.stringify(retryCounterFile)};
const count = (fs.existsSync(counterFile) ? Number(fs.readFileSync(counterFile, 'utf8')) : 0) + 1;
fs.writeFileSync(counterFile, String(count));
if (count === 1) {
  console.error('Transient mock failure on attempt 1');
  process.exit(1);
}
const imgPath = process.argv[2];
const overlayName = path.basename(imgPath, path.extname(imgPath)) + '_overlay.png';
fs.copyFileSync(imgPath, path.join(path.dirname(imgPath), overlayName));
console.log(JSON.stringify({
  overlayFilename: overlayName,
  maxProbability: 0.9125,
  experimentalSegmentation: {
    model: 'UNet (Experimental)',
    target: 'Separated instrument segmentation',
    status: 'Experimental',
    overlayFilename: overlayName,
    inputSize: 384,
    maskPixels: 24,
    maskCoveragePercent: 0.02,
    regionCount: 1,
    largestRegionPixels: 24,
    maxProbability: 0.9125,
    meanMaskProbability: 0.84,
    toothAxis: {
      status: 'Axis Extraction Unsuccessful',
      measuredAngleDeg: null,
      referenceAxis: 'Image vertical axis (uncalibrated)',
      isCalibrated: false,
      reason: 'Insufficient elongated tooth contour.'
    },
    disclaimer: 'Flaky retry test.'
  },
  isCorrect: 0,
  badgeText: 'Clinical Diagnosis Pending',
  riskLevel: 'Pending',
  confidence: null,
  toothInfo: 'Pending Identification',
  diagnoses: []
}));
`
  );

  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_SCRIPT_PATH: flakyScript,
    ML_TIMEOUT_MS: '5000'
  });
  const xrayBuf = await createPngBuffer(32, 32, 160, 160, 160);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'flaky_case.png', {
    patientId: 'P-RETRY'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();
  assert.equal(Number(fs.readFileSync(retryCounterFile, 'utf8')), 2);
  assert.equal(uploaded.experimentalSegmentation.maskPixels, 24);
  assert.equal(uploaded.experimentalSegmentation.toothAxis.status, 'Axis Extraction Unsuccessful');

  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${uploaded.id}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.match(html, /Potential Risk Detected/);
  assert.match(html, /Potential Instrument Separation/);
  assert.match(html, /Axis Extraction Unsuccessful/);
  assert.doesNotMatch(html, /Incomplete Assessment|Assessment Unavailable/);
});

test('Test 10: /xray/history pagination and /xray/image/:id authenticated on-demand streaming', async () => {
  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_TIMEOUT_MS: '5000'
  });

  // Fetch lightweight paginated history
  const page1Res = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history?limit=1&offset=0',
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(page1Res.status, 200);
  const page1 = await page1Res.json();
  assert.equal(page1.length, 1);

  const page2Res = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history?limit=1&offset=1',
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(page2Res.status, 200);
  const page2 = await page2Res.json();
  assert.equal(page2.length, 1);
  assert.notEqual(page1[0].id, page2[0].id);

  // Pick a scan that has both original image and overlay on disk
  const fullHistRes = await invokeApp(app, {
    method: 'GET',
    url: '/api/xray/history',
    headers: { authorization: `Bearer ${authToken}` }
  });
  const fullHistText = await fullHistRes.text();
  assert.equal(fullHistText.includes('data:image/png;base64,'), false);
  const fullHist = JSON.parse(fullHistText);
  const scanWithOverlay = fullHist.find(
    (item) => typeof item.imageUrl === 'string' && item.imageUrl.startsWith('/api/xray/image/')
      && typeof item.overlayUrl === 'string' && item.overlayUrl.startsWith('/api/xray/image/')
  );
  assert.ok(scanWithOverlay);
  const targetId = scanWithOverlay.id;

  // Unauthenticated request to image endpoint must be rejected
  const unauthImgRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/image/${targetId}?variant=original`
  });
  assert.equal(unauthImgRes.status, 401);

  // Bearer auth serves binary original radiograph
  const origResp = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/image/${targetId}?variant=original`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(origResp.status, 200);
  assert.match(String(origResp.headers['content-type'] || ''), /^image\//);
  const origBytes = await origResp.buffer();
  assert.ok(origBytes.length > 50);

  // Query token parameter serves binary overlay for web <img src>
  const tokenResp = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/image/${targetId}?variant=overlay&token=${encodeURIComponent(authToken)}`
  });
  assert.equal(tokenResp.status, 200);
  assert.match(String(tokenResp.headers['content-type'] || ''), /^image\//);
  const overlayBytes = await tokenResp.buffer();
  assert.ok(overlayBytes.length > 50);

  // Different user must not be able to read another user's image
  const otherRegRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/register',
    headers: { 'content-type': 'application/json' },
    bodyBuffer: Buffer.from(JSON.stringify({
      name: 'Other Clinician',
      email: `other_${Date.now()}@example.com`,
      password: 'password123',
      hospital: 'Other Clinic'
    }))
  });
  assert.equal(otherRegRes.status, 200);
  const otherData = await otherRegRes.json();
  const forbiddenResp = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/image/${targetId}?variant=original`,
    headers: { authorization: `Bearer ${otherData.token}` }
  });
  assert.equal(forbiddenResp.status, 404);
});

test('11. Stored XSS payloads in patient/profile fields are HTML-escaped and CSP nonce enforced', async () => {
  const segScript = path.join(tmpRoot, 'mock_xss_unet.js');
  fs.writeFileSync(
    segScript,
    `
console.log(JSON.stringify({
  maxProbability: 0.12,
  isCorrect: 0,
  badgeText: 'Clinical Diagnosis Pending',
  riskLevel: 'Pending',
  confidence: null,
  toothInfo: 'Tooth <script>alert(1)</script>',
  diagnoses: []
}));
`
  );
  const app = loadRoutesWithEnv({
    PYTHON_BIN: process.execPath,
    ML_SCRIPT_PATH: segScript,
    ML_TIMEOUT_MS: '5000'
  });

  // Update clinician hospital with XSS marker
  await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/profile',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${authToken}`
    },
    bodyBuffer: Buffer.from(JSON.stringify({
      name: 'Dr <img src=x onerror=alert(1)>',
      hospital: 'Hospital <script>window.pwn=1</script>'
    }))
  });

  const xrayBuf = await createPngBuffer(32, 32, 128, 128, 128);
  const uploadRes = await uploadBuffer(app, authToken, xrayBuf, 'xss_probe.png', {
    patientId: 'P-<xss>',
    patientName: 'Patient <b>Injected</b>',
    toothInfo: 'Tooth <script>alert(1)</script>'
  });
  assert.equal(uploadRes.status, 200);
  const uploaded = await uploadRes.json();

  const reportRes = await invokeApp(app, {
    method: 'GET',
    url: `/api/xray/report/${uploaded.id}`,
    headers: { authorization: `Bearer ${authToken}` }
  });
  assert.equal(reportRes.status, 200);
  const html = await reportRes.text();
  assert.doesNotMatch(html, /<script>window\.pwn=1<\/script>/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
  assert.match(html, /&lt;script&gt;window\.pwn=1&lt;\/script&gt;/);
  assert.match(String(reportRes.headers['content-security-policy'] || ''), /script-src 'nonce-/);
});

test('12. Header-only enforcement rejects query ?token= on general APIs and /health/python hides paths when unauthenticated', async () => {
  const app = loadRoutesWithEnv({
    PYTHON_BIN: 'nonexistent-python-executable-for-health-test'
  });

  const queryAuthMe = await invokeApp(app, {
    method: 'GET',
    url: `/api/auth/me?token=${encodeURIComponent(authToken)}`
  });
  assert.equal(queryAuthMe.status, 401);

  const pubHealth = await invokeApp(app, {
    method: 'GET',
    url: '/api/health/python'
  });
  assert.equal(pubHealth.status, 503);
  const pubJson = await pubHealth.json();
  assert.equal(pubJson.mlScriptPath, undefined);
  assert.equal(pubJson.pythonBin, undefined);
  assert.equal(pubJson.executable, undefined);

  const authHealth = await invokeApp(app, {
    method: 'GET',
    url: '/api/health/python',
    headers: { authorization: `Bearer ${authToken}` }
  });
  const authJson = await authHealth.json();
  assert.ok(typeof authJson.mlScriptPath === 'string');
});

test('13. Unrestricted SVG avatar upload is rejected and Logout revokes active JWT immediately', async () => {
  const app = loadRoutesWithEnv({});
  // Upload .svg avatar -> must be rejected cleanly with 400
  const form = new FormData();
  form.append('avatar', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
  const encoded = new Request('http://localhost/avatar', { method: 'POST', body: form });
  const buf = Buffer.from(await encoded.arrayBuffer());
  const svgRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/profile-picture',
    headers: {
      authorization: `Bearer ${authToken}`,
      'content-type': encoded.headers.get('content-type')
    },
    bodyBuffer: buf
  });
  assert.equal(svgRes.status, 400);

  // Register dedicated user to verify tokenVersion logout revocation
  const tempReg = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/register',
    headers: { 'content-type': 'application/json' },
    bodyBuffer: Buffer.from(JSON.stringify({
      email: `logout_test_${Date.now()}@example.com`,
      password: 'Password123!',
      name: 'Logout Test'
    }))
  });
  assert.equal(tempReg.status, 200);
  const { token: tempTok } = await tempReg.json();

  const logoutRes = await invokeApp(app, {
    method: 'POST',
    url: '/api/auth/logout',
    headers: { authorization: `Bearer ${tempTok}` }
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await invokeApp(app, {
    method: 'GET',
    url: '/api/auth/me',
    headers: { authorization: `Bearer ${tempTok}` }
  });
  assert.equal(afterLogout.status, 403);
});

test('14. server.js CORS allows localhost:3000 preflight/requests and rejects unauthorized origins', async () => {
  delete require.cache[require.resolve('../server')];
  const serverApp = require('../server');

  for (const allowedOrigin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173']) {
    const preflight = await invokeApp(serverApp, {
      method: 'OPTIONS',
      url: '/api/auth/login',
      headers: {
        origin: allowedOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,authorization'
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], allowedOrigin);
    assert.match(String(preflight.headers['access-control-allow-methods'] || ''), /POST/);
    assert.match(String(preflight.headers['access-control-allow-headers'] || ''), /Content-Type/i);
    assert.match(String(preflight.headers['access-control-allow-headers'] || ''), /Authorization/i);
  }

  const unauthorizedPreflight = await invokeApp(serverApp, {
    method: 'OPTIONS',
    url: '/api/auth/login',
    headers: {
      origin: 'https://malicious.example',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type'
    }
  });
  assert.equal(unauthorizedPreflight.headers['access-control-allow-origin'], undefined);

  const nativeAndroidRes = await invokeApp(serverApp, {
    method: 'GET',
    url: '/'
  });
  assert.equal(nativeAndroidRes.status, 200);
});
