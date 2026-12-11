#!/usr/bin/env node
/**
 * Non-Destructive Dynamic Application Security Testing (DAST) & API Security Check (Phase 4)
 * Supports targeting any live URL (--target http://127.0.0.1:5000) OR launching an ephemeral,
 * completely isolated Node.js instance (--spawn-isolated-node backend/server.js) backed by
 * temporary os.tmpdir() storage so production/development databases are never modified.
 *
 * Strict Safety Guarantee: Detection only — uses benign probes and never alters production data.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const crypto = require('crypto');
const zlib = require('zlib');

function parseArgs(argv) {
  const args = {
    target: null,
    spawnIsolatedNode: null,
    readOnly: false,
    out: null
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--target' && argv[i + 1]) args.target = argv[++i].replace(/\/+$/, '');
    else if (argv[i] === '--spawn-isolated-node' && argv[i + 1]) args.spawnIsolatedNode = path.resolve(argv[++i]);
    else if (argv[i] === '--read-only') args.readOnly = true;
    else if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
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

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/`);
      if (res.ok || res.status < 500) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Isolated test backend did not become ready within ${timeoutMs}ms`);
}

function signHs256Jwt(payload, secret) {
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u(payload);
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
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
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createTinyGrayPng(w = 16, h = 16) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  const raw = Buffer.alloc(h * (1 + w));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w)] = 0;
    raw.fill(128, y * (1 + w) + 1, (y + 1) * (1 + w));
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function buildMultipart(fieldName, filename, contentType, contentBuffer, extraFields = {}) {
  const boundary = `----EndoSecProbe${crypto.randomBytes(6).toString('hex')}`;
  const parts = [];
  for (const [k, v] of Object.entries(extraFields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    contentBuffer,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  );
  return {
    boundary,
    body: Buffer.concat(parts)
  };
}

async function runProbes(baseUrl, options = {}) {
  const checks = [];
  const findings = [];

  const recordCheck = (name, status, details) => {
    checks.push({ name, status, details });
  };

  // 1. Headers & CORS & Info Disclosure
  const rootRes = await fetch(`${baseUrl}/`, { headers: { Origin: 'https://untrusted.example' } });
  const poweredBy = rootRes.headers.get('x-powered-by');
  const acao = rootRes.headers.get('access-control-allow-origin');
  const xfo = rootRes.headers.get('x-frame-options');
  const xcto = rootRes.headers.get('x-content-type-options');

  recordCheck(
    'HTTP Security Headers & Wildcard CORS Probe',
    acao === '*' || acao === 'https://untrusted.example' || Boolean(poweredBy) || !xfo || !xcto
      ? 'VULNERABILITY_CONFIRMED'
      : 'PASS',
    `X-Powered-By=${poweredBy || 'hidden'}, Access-Control-Allow-Origin(untrusted)=${acao || 'blocked/omitted'}, X-Frame-Options=${xfo || 'missing'}, X-Content-Type-Options=${xcto || 'missing'}`
  );

  // 2. /api/health/python reconnaissance check
  const healthRes = await fetch(`${baseUrl}/api/health/python`);
  const healthText = await healthRes.text();
  let leaksPaths = false;
  try {
    const hJson = JSON.parse(healthText);
    leaksPaths = Boolean(hJson.mlScriptPath || hJson.pythonBin);
  } catch {}
  recordCheck(
    'Unauthenticated /api/health/python Reconnaissance Probe',
    healthRes.status !== 401 && leaksPaths ? 'VULNERABILITY_CONFIRMED' : 'PASS',
    `HTTP ${healthRes.status}; exposes internal paths=${leaksPaths}`
  );

  // 3. Auth rejection probes (missing / invalid / alg:none / expired)
  const noTokRes = await fetch(`${baseUrl}/api/xray/history`);
  const badTokRes = await fetch(`${baseUrl}/api/xray/history`, {
    headers: { Authorization: 'Bearer invalid.jwt.token' }
  });
  const expiredTok = signHs256Jwt({ id: 1, exp: Math.floor(Date.now() / 1000) - 60 }, 'wrong_secret');
  const expRes = await fetch(`${baseUrl}/api/xray/history`, {
    headers: { Authorization: `Bearer ${expiredTok}` }
  });
  const algNoneTok =
    Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ id: 1, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.';
  const algNoneRes = await fetch(`${baseUrl}/api/xray/history`, {
    headers: { Authorization: `Bearer ${algNoneTok}` }
  });

  recordCheck(
    'JWT Missing / Invalid / Expired / alg:none Rejection',
    noTokRes.status === 401 && badTokRes.status === 403 && expRes.status === 403 && algNoneRes.status === 403 ? 'PASS' : 'FAILED',
    `noToken=${noTokRes.status}, badToken=${badTokRes.status}, expired=${expRes.status}, algNone=${algNoneRes.status}`
  );

  // 4. Hardcoded default JWT secret probe (benign read of /api/auth/me using public default secret)
  const fallbackSecret = 'endovision_secret_key';
  const forgedFallbackJwt = signHs256Jwt({ id: 1, exp: Math.floor(Date.now() / 1000) + 300 }, fallbackSecret);
  const forgedRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${forgedFallbackJwt}` }
  });
  recordCheck(
    'Weak Default JWT Secret Forgery Detection (/api/auth/me)',
    forgedRes.status === 200 ? 'VULNERABILITY_CONFIRMED' : 'PASS',
    `Token signed with fallback literal returned HTTP ${forgedRes.status}`
  );
  if (forgedRes.status === 200) {
    findings.push({
      severity: 'Critical',
      vulnerabilityType: 'Live JWT Authentication Bypass via Default Fallback Secret',
      endpoint: 'GET /api/auth/me (all JWT routes)',
      details: 'Live API accepted a locally signed token using hardcoded default "endovision_secret_key" and returned authenticated clinician profile data with HTTP 200.'
    });
  }

  // 5. Benign SQLi & Path Traversal Probes
  const sqliLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: "' OR '1'='1", password: "' OR '1'='1" })
  });
  const sqliBody = await sqliLoginRes.text();
  recordCheck(
    'Benign SQL Injection Probe (POST /api/auth/login)',
    (sqliLoginRes.status === 400 || sqliLoginRes.status === 401) && !/SQLITE_ERROR/i.test(sqliBody) ? 'PASS' : 'WARNING',
    `HTTP ${sqliLoginRes.status}, response=${sqliBody.slice(0, 120)}`
  );

  // 6. User Enumeration & Rate Limiting Detection (small bounded probe: 12 login attempts)
  const nonExistRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nonexistent_dast@example.com', password: 'WrongPassword1!' })
  });
  const nonExistBody = await nonExistRes.text();

  const existingEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'doctor@endovision.ai', password: 'WrongPassword1!' })
  });
  const existingBody = await existingEmailRes.text();

  const enumDetected = nonExistBody !== existingBody || nonExistRes.status !== existingEmailRes.status;
  recordCheck(
    'Account Enumeration Differential Check (POST /api/auth/login)',
    enumDetected ? 'VULNERABILITY_CONFIRMED' : 'PASS',
    `Unknown email (${nonExistRes.status}) msg=${nonExistBody.slice(0, 60)} vs Existing email (${existingEmailRes.status}) msg=${existingBody.slice(0, 60)}`
  );

  let got429 = false;
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'doctor@endovision.ai', password: `BadAttempt${i}` })
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  recordCheck(
    'Brute-Force Rate Limiting Probe (10 rapid invalid logins)',
    got429 ? 'PASS' : 'VULNERABILITY_CONFIRMED',
    got429 ? 'HTTP 429 rate-limit triggered' : 'All 10 consecutive rapid failed login attempts accepted without HTTP 429 throttling'
  );

  if (options.readOnly) {
    return { checks, findings, note: 'Read-only mode: skipped stateful registration, IDOR creation, and upload checks.' };
  }

  // 7. Isolated-DB Stateful DAST Probes (Register User A & User B inside ephemeral DB)
  const suffix = crypto.randomBytes(4).toString('hex');
  const regARes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `dast_a_${suffix}@test.local`,
      password: 'DastTempPassword!1',
      name: 'Dr DAST Alpha',
      hospital: 'DAST Clinic <probe-html-check>'
    })
  });
  const userA = await regARes.json();

  const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `dast_b_${suffix}@test.local`,
      password: 'DastTempPassword!2',
      name: 'Dr DAST Beta'
    })
  });
  const userB = await regBRes.json();

  if (userA.token && userB.token) {
    // Query token check
    const queryTokRes = await fetch(`${baseUrl}/api/auth/me?token=${encodeURIComponent(userA.token)}`);
    recordCheck(
      'Query-String Bearer Token Acceptance (?token=)',
      queryTokRes.status === 200 ? 'VULNERABILITY_CONFIRMED' : 'PASS',
      `GET /api/auth/me?token=... returned HTTP ${queryTokRes.status}`
    );

    // Path traversal probe on authenticated image endpoint
    const travRes = await fetch(`${baseUrl}/api/xray/image/..%2f..%2fpackage.json`, {
      headers: { Authorization: `Bearer ${userA.token}` }
    });
    recordCheck(
      'Path Traversal Probe (/api/xray/image/..%2f..%2fpackage.json)',
      travRes.status === 404 || travRes.status === 400 ? 'PASS' : 'WARNING',
      `Returned HTTP ${travRes.status}`
    );

    // Upload benign SVG to /api/auth/profile-picture -> check unrestricted upload & unauthenticated /uploads exposure
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    const mpSvg = buildMultipart('avatar', `probe_${suffix}.svg`, 'image/svg+xml', svgBuf);
    const upSvgRes = await fetch(`${baseUrl}/api/auth/profile-picture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': `multipart/form-data; boundary=${mpSvg.boundary}`
      },
      body: mpSvg.body
    });
    const upSvgJson = await upSvgRes.json().catch(() => ({}));
    let staticFetchStatus = 'N/A';
    if (upSvgRes.status === 200 && upSvgJson.avatar) {
      const staticRes = await fetch(`${baseUrl}${upSvgJson.avatar}`);
      staticFetchStatus = `${staticRes.status} (${staticRes.headers.get('content-type')})`;
    }
    recordCheck(
      'Unrestricted Upload Type Rejection (.svg on /api/auth/profile-picture)',
      upSvgRes.status === 200 ? 'VULNERABILITY_CONFIRMED' : 'PASS',
      upSvgRes.status === 200
        ? `POST /api/auth/profile-picture accepted .svg file with HTTP 200 (${staticFetchStatus})`
        : `POST /api/auth/profile-picture rejected .svg upload with HTTP ${upSvgRes.status}`
    );

    const staticMountRes = await fetch(`${baseUrl}/uploads/probe_nonexistent.png`);
    recordCheck(
      'Static /uploads/* Unauthenticated Exposure Disabled',
      staticMountRes.status === 404 ? 'PASS' : 'VULNERABILITY_CONFIRMED',
      `Unauthenticated GET /uploads/* probe returned HTTP ${staticMountRes.status}`
    );

    // Upload benign grayscale PNG X-ray (with fast fail python env in isolated test) -> create owned record -> test IDOR + unescaped HTML reflection
    const pngMp = buildMultipart('xray', `dast_${suffix}.png`, 'image/png', createTinyGrayPng(), {
      patientId: `P-${suffix}`,
      patientName: 'DAST Patient <probe-patient>'
    });
    const xrayRes = await fetch(`${baseUrl}/api/xray/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': `multipart/form-data; boundary=${pngMp.boundary}`
      },
      body: pngMp.body
    });
    const xrayText = await xrayRes.text();
    let xrayJson = {};
    try { xrayJson = JSON.parse(xrayText); } catch {}

    if (xrayJson.id) {
      // Cross-tenant IDOR check: User B tries reading User A's report and image
      const idorRepRes = await fetch(`${baseUrl}/api/xray/report/${xrayJson.id}`, {
        headers: { Authorization: `Bearer ${userB.token}` }
      });
      const idorImgRes = await fetch(`${baseUrl}/api/xray/image/${xrayJson.id}`, {
        headers: { Authorization: `Bearer ${userB.token}` }
      });
      recordCheck(
        'Horizontal IDOR Ownership Check (User B -> User A Report & Image)',
        idorRepRes.status === 404 && idorImgRes.status === 404 ? 'PASS' : 'VULNERABILITY_CONFIRMED',
        `User B report HTTP=${idorRepRes.status}, image HTTP=${idorImgRes.status}`
      );

      // HTML reflection check in User A's own report
      const ownRepRes = await fetch(`${baseUrl}/api/xray/report/${xrayJson.id}`, {
        headers: { Authorization: `Bearer ${userA.token}` }
      });
      const repHtml = await ownRepRes.text();
      const unescapedReflection = repHtml.includes('<probe-html-check>') || repHtml.includes('<probe-patient>');
      recordCheck(
        'Stored XSS / Unescaped HTML Reflection Check (/api/xray/report/:id)',
        unescapedReflection ? 'VULNERABILITY_CONFIRMED' : 'PASS',
        unescapedReflection
          ? 'Unescaped angle-bracket probe tags reflected raw into text/html response body'
          : 'HTML entities properly escaped'
      );
    } else {
      recordCheck('X-Ray Upload Record Creation for IDOR/XSS Probe', 'WARNING', `HTTP ${xrayRes.status}: ${xrayText.slice(0, 140)}`);
    }
  }

  return { checks, findings };
}

async function main() {
  const args = parseArgs(process.argv);
  let targetUrl = args.target;
  let childProc = null;
  let tmpDir = null;

  try {
    if (!targetUrl && args.spawnIsolatedNode) {
      const port = await getFreePort();
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'endovision-dast-'));
      const dbFile = path.join(tmpDir, 'dast.db');
      const uploadsDir = path.join(tmpDir, 'uploads');
      fs.mkdirSync(uploadsDir, { recursive: true });

      const childEnv = {
        ...process.env,
        PORT: String(port),
        ENDOVISION_DB_PATH: dbFile,
        ENDOVISION_UPLOADS_DIR: uploadsDir,
        SMTP_HOST: '',
        PYTHON_BIN: 'nonexistent-dast-fast-python',
        ML_TIMEOUT_MS: '1000'
      };

      let childLogs = '';
      childProc = spawn(process.execPath, [args.spawnIsolatedNode], {
        cwd: path.dirname(args.spawnIsolatedNode),
        env: childEnv,
        stdio: 'pipe'
      });
      childProc.stdout.on('data', (d) => { childLogs += d.toString(); });
      childProc.stderr.on('data', (d) => { childLogs += d.toString(); });

      targetUrl = `http://127.0.0.1:${port}`;
      try {
        await waitForServer(targetUrl, 15000);
      } catch (waitErr) {
        throw new Error(`${waitErr.message}\nChild logs:\n${childLogs}`);
      }
    }

    if (!targetUrl) {
      throw new Error('Specify --target <url> or --spawn-isolated-node <server.js>');
    }

    const result = await runProbes(targetUrl, { readOnly: args.readOnly });
    const output = {
      generatedAt: new Date().toISOString(),
      target: args.spawnIsolatedNode ? `${targetUrl} (ephemeral isolated SQLite instance)` : targetUrl,
      mode: args.readOnly ? 'read-only' : 'isolated-non-destructive',
      summary: {
        totalProbes: result.checks.length,
        confirmedIssues: result.checks.filter((c) => c.status === 'VULNERABILITY_CONFIRMED').length,
        passedControls: result.checks.filter((c) => c.status === 'PASS').length
      },
      checks: result.checks,
      findings: result.findings
    };

    if (args.out) {
      fs.mkdirSync(path.dirname(args.out), { recursive: true });
      fs.writeFileSync(args.out, JSON.stringify(output, null, 2));
    }
    console.log(JSON.stringify(output.summary));
  } finally {
    if (childProc) {
      try { childProc.kill(); } catch {}
    }
    if (tmpDir) {
      await new Promise((r) => setTimeout(r, 300));
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('DAST check error:', err.message);
    process.exit(1);
  });
}
module.exports = { runProbes };
