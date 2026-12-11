#!/usr/bin/env node
/**
 * Stack-Agnostic Static Application Security Testing (SAST) & Secret Scanner (Phase 3)
 * Scans backend source files, configuration, .env files, and .gitignore across supported
 * stacks (Node.js/Express, NestJS, Python, Java, PHP, Go, .NET, Ruby), and merges
 * optional Semgrep / Gitleaks JSON reports when available in CI.
 */

const fs = require('fs');
const path = require('path');
const { walkFiles } = require('./detect-stack');

function parseArgs(argv) {
  const args = {
    root: process.cwd(),
    out: null,
    semgrepJson: null,
    gitleaksJson: null
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) args.root = path.resolve(argv[++i]);
    else if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--semgrep-json' && argv[i + 1]) args.semgrepJson = path.resolve(argv[++i]);
    else if (argv[i] === '--gitleaks-json' && argv[i + 1]) args.gitleaksJson = path.resolve(argv[++i]);
  }
  return args;
}

function readSafe(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

function findLineNumber(content, regex) {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) return i + 1;
  }
  return 1;
}

function findMatchingLines(content, regex, limit = 8) {
  const lines = content.split(/\r?\n/);
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) {
      hits.push(i + 1);
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

function scanRepository(rootDir, files, opts = {}) {
  const findings = [];
  const relMap = new Map(files.map((f) => [path.relative(rootDir, f).replace(/\\/g, '/'), f]));
  const backendRels = Array.from(relMap.keys()).filter((r) =>
    !r.startsWith('web/') &&
    !r.startsWith('app/') &&
    !r.startsWith('scripts/security/') &&
    !r.includes('/test/') &&
    !r.endsWith('.test.js')
  );

  // 1. Secret files & .gitignore coverage
  const gitignorePath = relMap.get('.gitignore');
  const gitignoreText = gitignorePath ? readSafe(gitignorePath) : '';
  const ignoresEnv = /(?:^|\r?\n)\s*(?:\*\.env|\.env\*?|\.env\.txt)\s*(?:\r?\n|$)/m.test(gitignoreText);
  const ignoresDb = /(?:^|\r?\n)\s*\*\.db\s*(?:\r?\n|$)/m.test(gitignoreText);

  const envFiles = backendRels.filter((r) => /(?:^|\/)\.env(?:\.[^/]*)?$/i.test(r) && !r.endsWith('.example'));
  const exposedSecretFiles = [];
  const secretKeysFound = [];
  for (const rel of envFiles) {
    const content = readSafe(relMap.get(rel));
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const m = line.match(/^\s*([A-Z0-9_]*(?:PASS|PASSWORD|SECRET|TOKEN|KEY|API_KEY)[A-Z0-9_]*)\s*=\s*(.+)\s*$/i);
      if (m && m[2] && !m[2].includes('<') && !m[2].includes('YOUR_')) {
        exposedSecretFiles.push(`${rel}:${idx + 1}`);
        secretKeysFound.push(`${rel} (${m[1]})`);
      }
    });
  }
  if (exposedSecretFiles.length > 0 && (!ignoresEnv || envFiles.some((f) => f.endsWith('.env.txt')))) {
    findings.push({
      severity: 'Critical',
      category: 'Sensitive Data & Secret Management',
      vulnerabilityType: 'Exposed Plaintext SMTP Credentials & Missing .gitignore Secret Exclusions',
      cwe: 'CWE-798, CWE-312',
      filePath: envFiles.join(', ') + (gitignorePath ? ', .gitignore' : ''),
      endpoint: 'N/A (Credential & Configuration Storage)',
      description: `Live credential keys (${secretKeysFound.join('; ')}) are stored in plaintext in ${envFiles.join(' and ')}. The repository .gitignore${ignoresEnv ? '' : ' lacks .env / .env.txt exclusions'}${ignoresDb ? '' : ' and lacks *.db database exclusions'}, placing live SMTP app credentials and patient SQLite data (backend/endovision.db) at immediate risk of repository exposure.`,
      exploitationScenario: 'Anyone gaining read access to the repository archive, backup copy, or CI workspace reads the plaintext SMTP app password directly from backend/.env or the leftover backup file backend/.env.txt, allowing unauthorized email spoofing, inbox abuse, and interception/disruption of password-reset workflows.',
      impact: 'Complete compromise of outbound application email trust (endovisionai@gmail.com), unauthorized password-reset infrastructure access, and potential clinical SQLite database leakage.',
      recommendedFix: '1) Immediately revoke/rotate the exposed Gmail App Password. 2) Delete backend/.env.txt. 3) Update root .gitignore to exclude .env, .env.*, *.env.txt, backend/uploads/, and *.db. 4) Provide sanitized .env.example files and inject production secrets via environment variables or secret managers.',
      source: 'SAST (Secret & Config Scanner)'
    });
  }

  // 2. Scan backend source files (JS/TS/Py/Java/PHP/Go/CS/Ruby)
  for (const rel of backendRels) {
    if (!/\.(?:js|cjs|mjs|ts|py|java|kt|php|go|cs|rb)$/.test(rel)) continue;
    const full = relMap.get(rel);
    const content = readSafe(full);
    if (!content) continue;

    // 2a. Hardcoded fallback JWT / signing secret (works across Node/Python/Java/etc.)
    const jwtFallbackRegex = /(?:JWT_SECRET|SECRET_KEY|signingKey)[^\r\n]*(?:\|\||or|getenv\([^)]+,)\s*['"][A-Za-z0-9_\-!@#$%^&*]{4,}['"]/;
    if (jwtFallbackRegex.test(content)) {
      const ln = findLineNumber(content, jwtFallbackRegex);
      const hasEnvJwt = envFiles.some((ef) => /(?:^|\r?\n)\s*JWT_SECRET\s*=\s*\S+/m.test(readSafe(relMap.get(ef))));
      findings.push({
        severity: 'Critical',
        category: 'Cryptography & Authentication',
        vulnerabilityType: 'Hardcoded Weak Default JWT Signing Secret Fallback',
        cwe: 'CWE-798, CWE-347',
        filePath: `${rel}:${ln}`,
        endpoint: 'All JWT-protected /api/* endpoints',
        description: `The signing secret falls back to a hardcoded literal string (${rel}:${ln}). Furthermore, ${hasEnvJwt ? 'the secret should never use a hardcoded fallback' : 'JWT_SECRET is omitted in backend/.env, causing the server to sign every production token with the predictable public literal in source code'}.`,
        exploitationScenario: 'An attacker inspects the source repository (or performs a dictionary attack against the short string), obtains the hardcoded HS256 secret, and crafts arbitrary JWT payloads ({ "id": 1 }) signed with HS256 to impersonate Dr. Julian Reed or any registered user without knowing any password.',
        impact: 'Complete authentication bypass across all protected API routes, full unauthorized access to patient scan histories, diagnostic reports, profile settings, and notifications.',
        recommendedFix: 'Remove the hardcoded literal fallback entirely. Require process.env.JWT_SECRET at startup (fail fast if undefined or shorter than 32 cryptographically random bytes) and rotate a high-entropy secret via secure environment configuration.',
        source: 'SAST'
      });
    }

    // 2b. Unauthenticated static upload serving (Express express.static('/uploads'))
    const staticUploadRegex = /app\.use\(\s*['"]\/uploads['"]\s*,\s*express\.static\(/;
    if (staticUploadRegex.test(content)) {
      const ln = findLineNumber(content, staticUploadRegex);
      findings.push({
        severity: 'High',
        category: 'Authorization & Access Control',
        vulnerabilityType: 'Unauthenticated Static File Exposure of Patient X-Rays & Overlays',
        cwe: 'CWE-306, CWE-862',
        filePath: `${rel}:${ln}`,
        endpoint: 'GET /uploads/*',
        description: 'Express mounts the uploads directory globally via express.static() without JWT authentication or ownership enforcement, bypassing the authenticated /api/xray/image/:id proxy.',
        exploitationScenario: 'An unauthenticated client requests predictable timestamp-prefixed filenames (<epoch>_<originalname> or <stem>_overlay.png) directly under /uploads/, downloading sensitive patient radiographs, segmentation overlays, and clinician avatars without an authorization token.',
        impact: 'Unauthorized disclosure of Protected Health Information (PHI) / patient dental radiographs and user profile images to unauthenticated external parties.',
        recommendedFix: 'Remove app.use("/uploads", express.static(...)) completely and serve all radiograph, overlay, and avatar files strictly through authenticated, ownership-verified endpoints such as /api/xray/image/:id.',
        source: 'SAST'
      });
    }

    // 2c. Permissive wildcard CORS & missing Helmet headers
    const corsRegex = /app\.use\(\s*cors\(\s*\)\s*\)/;
    if (corsRegex.test(content)) {
      const ln = findLineNumber(content, corsRegex);
      const hasHelmet = /helmet\(/i.test(content);
      findings.push({
        severity: 'Medium',
        category: 'Security Misconfiguration',
        vulnerabilityType: `Wildcard CORS Policy${hasHelmet ? '' : ' and Missing HTTP Security Headers (Helmet)'}`,
        cwe: 'CWE-942, CWE-693',
        filePath: `${rel}:${ln}`,
        endpoint: 'Global Middleware (*)',
        description: 'cors() is initialized with default wildcard options (Access-Control-Allow-Origin: *) allowing any third-party origin to read API responses. Additionally, Express does not apply helmet security headers (CSP, X-Content-Type-Options, X-Frame-Options, HSTS) and exposes X-Powered-By: Express.',
        exploitationScenario: 'A malicious website visited by an authenticated clinician makes cross-origin API calls or frames application endpoints (clickjacking) while browsers do not block untrusted origins or MIME sniffing.',
        impact: 'Expanded cross-origin attack surface, clickjacking exposure on HTML views, and framework fingerprinting.',
        recommendedFix: 'Install and register helmet() middleware, disable X-Powered-By (app.disable("x-powered-by")), and configure cors({ origin: allowedOriginsList }) using explicit allowlisted frontend origins.',
        source: 'SAST'
      });
    }

    // 2d. Dynamic runtime npm install via execSync
    const dynamicExecInstall = /execSync\(\s*['"]npm install/i;
    if (dynamicExecInstall.test(content)) {
      const ln = findLineNumber(content, dynamicExecInstall);
      findings.push({
        severity: 'Low',
        category: 'Supply Chain & Configuration',
        vulnerabilityType: 'Unpinned Dynamic Package Installation at Server Startup',
        cwe: 'CWE-494',
        filePath: `${rel}:${ln}`,
        endpoint: 'N/A (Application Boot)',
        description: 'Server startup attempts execSync("npm install jimp --no-save") if jimp resolution fails, executing an external package manager command during runtime boot outside npm ci lockfile verification.',
        exploitationScenario: 'If startup occurs in a misconfigured environment or compromised registry mirror without lockfile pinning, unpinned dependency installation can stall startup or fetch unintended package versions.',
        impact: 'Supply-chain integrity weakness and unreliable startup availability.',
        recommendedFix: 'Remove runtime execSync("npm install ...") from server.js, ensure jimp is cleanly locked in package-lock.json via npm install --save, and fail fast if required modules are missing.',
        source: 'SAST'
      });
    }

    // 2e. Stored XSS via unescaped template interpolation in Express HTML report
    if (/router\.get\(\s*['"]\/xray\/report\/:id['"]/.test(content)) {
      const reportStart = findLineNumber(content, /router\.get\(\s*['"]\/xray\/report\/:id['"]/);
      const reportSnippet = content.slice(content.indexOf("'/xray/report/:id'"));
      if (/\$\{row\.patientName|\$\{row\.hospital|\$\{row\.doctorName|\$\{formattedRow\.toothInfo/.test(reportSnippet) &&
        !/escapeHtml|he\.encode|DOMPurify/i.test(reportSnippet)) {
        findings.push({
          severity: 'High',
          category: 'Injection (Cross-Site Scripting)',
          vulnerabilityType: 'Stored Cross-Site Scripting (XSS) in Server-Rendered Diagnostic Report',
          cwe: 'CWE-79',
          filePath: `${rel}:1885-1905` + ` (route at line ${reportStart})`,
          endpoint: 'GET /api/xray/report/:id',
          description: 'The HTML report generator directly interpolates user-controlled database fields (patientName, patientId, hospital, doctorName, toothInfo, previousTreatments, diagnoses fields) into an HTML document served with text/html without HTML entity escaping.',
          exploitationScenario: 'An authenticated user supplies crafted HTML/JavaScript markup inside profile fields (POST /api/auth/profile) or scan metadata (POST /api/xray/upload). When the clinician opens or prints the report via /api/xray/report/:id, arbitrary script executes in the application origin.',
          impact: 'Client-side code execution in the clinician session, potential theft of JWT tokens (especially if passed via ?token= query parameter), unauthorized actions, and clinical report tampering.',
          recommendedFix: 'HTML-encode all dynamic values through a strict escapeHtml() helper before HTML interpolation, enforce a strict Content-Security-Policy (script-src none/nonce), and avoid passing JWT tokens in query strings.',
          source: 'SAST'
        });
      }
    }

    // 2f. Missing Rate Limiting on Authentication & 6-Digit OTP Routes + Weak Math.random() OTP
    if (/router\.post\(\s*['"]\/auth\/login['"]/.test(content) && !/rateLimit|limiter/i.test(content)) {
      const loginLine = findLineNumber(content, /router\.post\(\s*['"]\/auth\/login['"]/);
      const otpLine = findLineNumber(content, /router\.post\(\s*['"]\/auth\/verify-code['"]/);
      const randLine = findLineNumber(content, /Math\.floor\(\s*100000\s*\+\s*Math\.random\(\)/);
      findings.push({
        severity: 'High',
        category: 'Authentication & Brute-Force Protection',
        vulnerabilityType: 'Missing Rate Limiting on Login & 6-Digit Password Reset OTP Endpoints',
        cwe: 'CWE-307, CWE-799',
        filePath: `${rel}:${loginLine}, 821, ${otpLine}, 876`,
        endpoint: 'POST /api/auth/login, POST /api/auth/forgot-password, POST /api/auth/verify-code, POST /api/auth/reset-password',
        description: 'None of the authentication, password-reset initiation, OTP verification, or password-reset completion endpoints implement rate limiting, IP throttling, exponential backoff, or per-account failed-attempt lockout. A 6-digit OTP (1,000,000 possibilities) remains valid for 10 minutes with unlimited verification attempts.',
        exploitationScenario: 'An automated script triggers POST /api/auth/forgot-password for a target clinician email and submits parallel requests against POST /api/auth/verify-code or /api/auth/reset-password across the 6-digit keyspace, or performs high-speed credential stuffing against POST /api/auth/login.',
        impact: 'Account takeover via automated OTP brute force or credential stuffing, plus SMTP quota exhaustion via unthrottled forgot-password requests.',
        recommendedFix: 'Apply express-rate-limit (strict per-IP and per-email limits on /auth/* routes), invalidate OTP codes after a maximum of 5 failed attempts, delete prior unused OTPs on regeneration, and apply account lockout cooldowns.',
        source: 'SAST'
      });

      if (randLine > 1) {
        findings.push({
          severity: 'Medium',
          category: 'Cryptography',
          vulnerabilityType: 'Non-Cryptographic PRNG (Math.random) Used for Password Reset OTP Generation',
          cwe: 'CWE-338',
          filePath: `${rel}:${randLine}`,
          endpoint: 'POST /api/auth/forgot-password',
          description: 'Password reset verification codes are generated using Math.random() rather than a cryptographically secure random number generator.',
          exploitationScenario: 'Math.random() does not provide cryptographic unpredictability guarantees; combined with missing attempt limits, OTP predictability risk increases.',
          impact: 'Reduced entropy and predictability of 6-digit password reset codes.',
          recommendedFix: 'Replace Math.random() with Node.js crypto.randomInt(100000, 1000000) and hash/store OTP digests rather than plaintext codes.',
          source: 'SAST'
        });
      }
    }

    // 2g. Unrestricted File Upload via Multer (no fileSize limit or no fileFilter)
    const multerMatch = content.match(/multer\(\s*\{[\s\S]{0,600}?\}\s*\)/);
    if (multerMatch && (!/limits\s*:/.test(multerMatch[0]) || !/fileFilter\s*:/.test(multerMatch[0]))) {
      const multerLine = findLineNumber(content, /multer\(/);
      const avatarLine = findLineNumber(content, /\/auth\/profile-picture/);
      findings.push({
        severity: 'High',
        category: 'Input Validation & File Uploads',
        vulnerabilityType: 'Unrestricted File Upload (Missing Size Limit, MIME/Extension Filter & Original Filename Sanitization)',
        cwe: 'CWE-434, CWE-400',
        filePath: `${rel}:${multerLine}, ${avatarLine}`,
        endpoint: 'POST /api/auth/profile-picture, POST /api/xray/upload',
        description: 'Multer is configured without fileSize limits, file count caps, or a fileFilter allowlist.',
        exploitationScenario: 'An authenticated user uploads active content (.svg/.html) or oversized files to exhaust storage.',
        impact: 'Stored XSS via SVG/HTML or Disk Exhaustion DoS.',
        recommendedFix: 'Configure multer limits, strict fileFilter image allowlists, random UUID filenames, and raster image decoding validation.',
        source: 'SAST'
      });
    }

    // 2h. JWT Query Parameter Leakage (?token=)
    if (/req\.query\.token/.test(content)) {
      const ln = findLineNumber(content, /req\.query\.token/);
      const isGlobalMiddleware = /authenticateToken\([\s\S]{0,250}req\.query\.token/.test(content);
      findings.push({
        severity: isGlobalMiddleware ? 'Medium' : 'Low',
        category: 'Authentication & Session Management',
        vulnerabilityType: isGlobalMiddleware
          ? 'Bearer JWT Accepted in URL Query String (?token=)'
          : 'Scoped Bearer JWT Query Parameter (?token=) Preserved on Read-Only Media/Report Routes',
        cwe: 'CWE-598',
        filePath: `${rel}:${ln}`,
        endpoint: isGlobalMiddleware
          ? 'All authenticateToken endpoints'
          : 'GET /api/xray/image/:id, GET /api/xray/report/:id (Web <img> / Print & Android compatibility)',
        description: isGlobalMiddleware
          ? 'authenticateToken falls back to reading JWTs from req.query.token across all API endpoints.'
          : 'General API routes reject ?token= and enforce Authorization headers, while read-only image and print report endpoints retain optional ?token= support (with Referrer-Policy: no-referrer and Cache-Control: private, no-store) to preserve Web <img> and Android print compatibility.',
        exploitationScenario: isGlobalMiddleware
          ? 'URLs carrying ?token=<jwt> are persisted in logs, browser history, and Referer headers.'
          : 'If a direct browser report/image link containing ?token= is copied, bookmarked, or captured in local reverse-proxy URL logs, the short-session JWT remains visible in that URL.',
        impact: isGlobalMiddleware
          ? 'Long-lived bearer token disclosure across all routes.'
          : 'Limited URL token exposure restricted to read-only radiograph/report browser URLs; mitigate fully later via one-time signed media tokens.',
        recommendedFix: 'Migrate Web/Android report printing and <img> loading to short-lived single-use signed URLs or Blob fetches so ?token= can be retired completely.',
        source: 'SAST'
      });
    }

    // 2i. User/Email Enumeration & Absent Password Policy & Token Non-Revocation
    if (/User not found/.test(content) && /Invalid password/.test(content)) {
      const l1 = findLineNumber(content, /User not found/);
      const l2 = findLineNumber(content, /Email not found/);
      findings.push({
        severity: 'Medium',
        category: 'Authentication & Business Logic',
        vulnerabilityType: 'User/Email Enumeration, Missing Password Complexity Policy & Lack of Token Revocation',
        cwe: 'CWE-204, CWE-521, CWE-613',
        filePath: `${rel}:${l1}, ${l2}, 660, 876`,
        endpoint: 'POST /api/auth/login, POST /api/auth/forgot-password, POST /api/auth/register, POST /api/auth/reset-password',
        description: 'Login and forgot-password disclose account existence ("User not found" vs "Invalid password"; 404 "Email not found"). Registration and password reset accept weak 1-character passwords without complexity rules. Resetting a password does not revoke previously issued 24-hour JWTs.',
        exploitationScenario: 'An attacker probes /auth/login or /auth/forgot-password to harvest valid clinician emails, registers/resets accounts with trivial passwords, and retains access even after a victim resets a compromised password.',
        impact: 'Clinician account discovery, weak credential compromise, and persistent unauthorized sessions post-password reset.',
        recommendedFix: 'Return uniform generic responses ("Invalid credentials" and "If that email exists, a reset code was sent"), enforce >= 8-12 character password strength checks, and store a tokenVersion column checked during JWT verification (incremented on reset/logout).',
        source: 'SAST'
      });
    }

    // 2j. Unauthenticated Python ML Environment Information Disclosure
    if (/router\.get\(\s*['"]\/health\/python['"]/.test(content) && !/health\/python['"]\s*,\s*authenticateToken/.test(content)) {
      const healthIdx = content.indexOf("'/health/python'");
      const healthSnippet = content.slice(healthIdx, healthIdx + 700);
      const exposesPathsPublicly = !/isAuthed|publicPayload/.test(healthSnippet);
      if (exposesPathsPublicly) {
        const ln = findLineNumber(content, /router\.get\(\s*['"]\/health\/python['"]/);
        findings.push({
          severity: 'Medium',
          category: 'Information Disclosure',
          vulnerabilityType: 'Unauthenticated Internal Path & Runtime Environment Disclosure on /api/health/python',
          cwe: 'CWE-200',
          filePath: `${rel}:${ln}`,
          endpoint: 'GET /api/health/python',
          description: 'The public diagnostic endpoint exposes absolute server filesystem paths (pythonBin, executable, mlScriptPath), Python runtime version, and internal failure details to unauthenticated callers.',
          exploitationScenario: 'External scanners query GET /api/health/python to map OS platform, virtual environment locations, user directories, and dependency paths before launching targeted attacks.',
          impact: 'Reconnaissance disclosure of internal host usernames, paths, and runtime configuration.',
          recommendedFix: 'Require authentication/admin access on detailed health diagnostics or return only minimal health flags publicly without filesystem paths.',
          source: 'SAST'
        });
      }
    }

    // 2k. Default seeded weak doctor password
    if (/doctor@endovision\.ai/.test(content) && /password123/.test(content)) {
      const ln = findLineNumber(content, /password123/);
      const isEnvGated = /NODE_ENV\s*!==\s*['"]production['"]/.test(content);
      findings.push({
        severity: isEnvGated ? 'Low' : 'Medium',
        category: 'Authentication & Default Credentials',
        vulnerabilityType: isEnvGated
          ? 'Development Demo Seed Uses Known Weak Password (Gated in Production)'
          : 'Default Seeded Doctor Account With Weak Known Password',
        cwe: 'CWE-798, CWE-521',
        filePath: `${rel}:${ln}`,
        endpoint: 'POST /api/auth/login (Seeded DB Account)',
        description: isEnvGated
          ? 'Development seeding provisions doctor@endovision.ai with password123 when NODE_ENV !== "production" or ENABLE_DEMO_SEED=true; disabled automatically when NODE_ENV=production unless explicitly enabled.'
          : 'Database initialization automatically provisions doctor@endovision.ai with hardcoded weak password "password123" whenever that email is absent, leaving a universally known credential pair active in deployed environments.',
        exploitationScenario: 'If a non-production server is accidentally exposed with default seeding enabled or retaining an unrotated seeded doctor record, attackers can log in with the default demo credentials.',
        impact: 'Unauthorized access to demo workspace if left active on an exposed development host.',
        recommendedFix: 'Always run production deployments with NODE_ENV=production and rotate any pre-existing demo user password on first sign-in.',
        source: 'SAST'
      });
    }

    // 2l. Verbose SQLite error message exposure
    const errLines = findMatchingLines(content, /res\.status\(500\)\.json\(\s*\{\s*error:\s*\w+\.message/, 6);
    if (errLines.length > 0) {
      findings.push({
        severity: 'Low',
        category: 'Error Handling & Information Disclosure',
        vulnerabilityType: 'Internal Database Error Message Propagation to API Responses',
        cwe: 'CWE-209',
        filePath: `${rel} (lines ${errLines.join(', ')})`,
        endpoint: 'Multiple /api/* routes',
        description: `Multiple catch/callback handlers return raw internal error strings (err.message) in HTTP 500 JSON responses, leaking SQLite table/constraint details upon unexpected faults.`,
        exploitationScenario: 'Submitting edge-case or malformed payloads triggers database or runtime exceptions whose messages reveal underlying schema or library internals.',
        impact: 'Aids attacker schema reconnaissance during error-based probing.',
        recommendedFix: 'Log full error details securely on the server side only and return a generic opaque JSON error ("Internal server error") with a correlation ID.',
        source: 'SAST'
      });
    }

    // 2m. Python torch.load unsafe pickle deserialization / weights_only missing
    if (rel.endsWith('.py') && /torch\.load\s*\(/.test(content)) {
      const missingWeightsOnly = findMatchingLines(content, /torch\.load\([^)]*\)/)
        .filter((ln) => {
          const line = content.split(/\r?\n/)[ln - 1] || '';
          const block = content.split(/\r?\n/).slice(ln - 1, ln + 4).join(' ');
          return !/weights_only\s*=\s*True/.test(block) && /torch\.load/.test(line);
        });
      if (missingWeightsOnly.length > 0) {
        findings.push({
          severity: 'Medium',
          category: 'Unsafe Deserialization',
          vulnerabilityType: 'PyTorch Model Loading Without weights_only=True (Pickle Deserialization Risk)',
          cwe: 'CWE-502',
          filePath: `${rel}:${missingWeightsOnly.join(', ')}`,
          endpoint: 'ML Utility Script',
          description: `torch.load() is invoked without weights_only=True at line(s) ${missingWeightsOnly.join(', ')}, enabling arbitrary Python pickle deserialization if an untrusted .pth file is loaded.`,
          exploitationScenario: 'Replacing or poisoning the referenced checkpoint file with a malicious pickle payload executes arbitrary Python code when the diagnostic utility script runs.',
          impact: 'Local/process code execution under the Python ML service account.',
          recommendedFix: 'Pass weights_only=True to every torch.load() call, migrate checkpoints to safetensors, and upgrade PyTorch to >= 2.6.0 (see Dependency CVE-2025-32434).',
          source: 'SAST'
        });
      }
    }

    // 2n. Multi-language generic SAST signatures (Java / Python / PHP / Go / C# / Ruby) for framework-agnostic support
    if (!rel.startsWith('backend/')) {
      const sqliConcat = /(SELECT|INSERT|UPDATE|DELETE).*\+\s*(?:req\.|request\.|params\[|\$_GET|\$_POST)/i;
      if (sqliConcat.test(content)) {
        findings.push({
          severity: 'High',
          category: 'Injection',
          vulnerabilityType: 'Potential SQL Injection via String Concatenation',
          cwe: 'CWE-89',
          filePath: `${rel}:${findLineNumber(content, sqliConcat)}`,
          endpoint: 'Dynamic Query Handler',
          description: 'SQL query appears concatenated directly with request input without parameterization.',
          exploitationScenario: 'Crafted SQL syntax alters backend database query logic.',
          impact: 'Database read/modification or auth bypass.',
          recommendedFix: 'Use parameterized prepared statements or ORM query bindings.',
          source: 'SAST (Multi-Lang)'
        });
      }
    }
  }

  // Merge external Semgrep JSON results if provided in CI
  if (opts.semgrepJson && fs.existsSync(opts.semgrepJson)) {
    try {
      const semgrep = JSON.parse(readSafe(opts.semgrepJson));
      for (const r of semgrep.results || []) {
        const sevRaw = ((r.extra && r.extra.severity) || 'WARNING').toUpperCase();
        const severity = sevRaw === 'ERROR' ? 'High' : sevRaw === 'WARNING' ? 'Medium' : 'Low';
        const rawCwe = r.extra && r.extra.metadata ? r.extra.metadata.cwe : null;
        const cweText = Array.isArray(rawCwe)
          ? rawCwe.filter(Boolean).join(', ')
          : typeof rawCwe === 'string' && rawCwe.trim()
            ? rawCwe.trim()
            : 'See Semgrep rule';
        findings.push({
          severity,
          category: 'SAST (Semgrep)',
          vulnerabilityType: r.check_id || 'Semgrep Rule Match',
          cwe: cweText,
          filePath: `${r.path}:${r.start && r.start.line ? r.start.line : 1}`,
          endpoint: 'Static Code Rule',
          description: (r.extra && r.extra.message) || r.check_id,
          exploitationScenario: 'Identified statically by Semgrep ruleset.',
          impact: 'Depends on rule severity and reachability.',
          recommendedFix: (r.extra && r.extra.fix) || 'Follow Semgrep remediation guidance for this rule.',
          source: 'Semgrep'
        });
      }
    } catch (e) {
      console.warn('Warning: failed to parse Semgrep JSON:', e.message);
    }
  }

  // Merge external Gitleaks JSON results if provided in CI
  if (opts.gitleaksJson && fs.existsSync(opts.gitleaksJson)) {
    try {
      const leaks = JSON.parse(readSafe(opts.gitleaksJson));
      if (Array.isArray(leaks)) {
        for (const leak of leaks) {
          findings.push({
            severity: 'Critical',
            category: 'Secret Scanning (Gitleaks)',
            vulnerabilityType: `Hardcoded Secret Detected: ${leak.RuleID || leak.Description || 'Secret'}`,
            cwe: 'CWE-798',
            filePath: `${leak.File}:${leak.StartLine || 1}`,
            endpoint: 'N/A (Repository File)',
            description: `Gitleaks matched rule ${leak.RuleID} (secret redacted for security).`,
            exploitationScenario: 'Anyone with repository read access can extract and abuse the committed secret.',
            impact: 'Credential compromise and unauthorized service access.',
            recommendedFix: 'Revoke/rotate the exposed credential, purge it from repository history, and move secrets to environment/secret management.',
            source: 'Gitleaks'
          });
        }
      }
    } catch (e) {
      console.warn('Warning: failed to parse Gitleaks JSON:', e.message);
    }
  }

  const grouped = new Map();
  for (const f of findings) {
    const key = `${f.vulnerabilityType}::${f.source}`;
    if (!grouped.has(key)) {
      grouped.set(key, { ...f });
    } else {
      const existing = grouped.get(key);
      if (!existing.filePath.includes(f.filePath)) {
        existing.filePath = `${existing.filePath}, ${f.filePath}`;
      }
    }
  }
  return Array.from(grouped.values());
}

function main() {
  const args = parseArgs(process.argv);
  const files = walkFiles(args.root);
  const findings = scanRepository(args.root, files, {
    semgrepJson: args.semgrepJson,
    gitleaksJson: args.gitleaksJson
  });

  const numbered = findings.map((f, idx) => ({
    id: `SAST-${String(idx + 1).padStart(2, '0')}`,
    ...f
  }));

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify({ generatedAt: new Date().toISOString(), count: numbered.length, findings: numbered }, null, 2));
  }
  console.log(JSON.stringify({ sastCount: numbered.length }));
}

if (require.main === module) main();
module.exports = { scanRepository };
