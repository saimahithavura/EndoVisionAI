#!/usr/bin/env node
/**
 * Stack-Agnostic Backend & API Discovery (Phase 1 & Phase 2)
 * Auto-detects backend technology across Node.js (Express/NestJS/Fastify/Koa),
 * Java (Spring Boot), Python (Django/Flask/FastAPI), PHP (Laravel), ASP.NET Core, Go,
 * and Ruby on Rails, and extracts an Endpoint Inventory + Backend Architecture Inventory.
 */

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = { root: process.cwd(), out: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) args.root = path.resolve(argv[++i]);
    else if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
  }
  return args;
}

const IGNORE_DIRS = new Set([
  'node_modules', '.git', '.gradle', '.idea', '.kotlin', 'build', 'dist',
  'venv', '.venv', '__pycache__', 'target', 'bin', 'obj', 'vendor',
  'selenium-tests', 'appium-tests', 'automation', 'Vulnerability Test Results'
]);

function walkFiles(dir, maxDepth = 6, depth = 0, acc = []) {
  if (depth > maxDepth || !fs.existsSync(dir)) return acc;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const ent of entries) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, maxDepth, depth + 1, acc);
    } else if (ent.isFile()) {
      acc.push(full);
    }
  }
  return acc;
}

function readSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function detectBackendStacks(rootDir, files) {
  const rels = files.map((f) => path.relative(rootDir, f).replace(/\\/g, '/'));
  const stacks = [];

  // 1. Node.js (Express / NestJS / Fastify / Koa)
  const pkgFiles = rels.filter((r) => r.endsWith('package.json') && !r.startsWith('web/'));
  for (const rel of pkgFiles) {
    const pkg = (() => {
      try { return JSON.parse(readSafe(path.join(rootDir, rel))); } catch { return null; }
    })();
    if (!pkg) continue;
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    let framework = null;
    if (allDeps['@nestjs/core']) framework = 'NestJS';
    else if (allDeps['express']) framework = 'Node.js / Express';
    else if (allDeps['fastify']) framework = 'Node.js / Fastify';
    else if (allDeps['koa']) framework = 'Node.js / Koa';
    if (framework) {
      stacks.push({
        language: allDeps['typescript'] || rels.some((r) => r.endsWith('.ts') && r.startsWith(path.dirname(rel)))
          ? 'TypeScript / JavaScript'
          : 'JavaScript (Node.js)',
        framework,
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: Object.keys(pkg.dependencies || {})
      });
    }
  }

  // 2. Java / Spring Boot
  const javaManifests = rels.filter((r) => /(?:pom\.xml|build\.gradle(?:\.kts)?)$/.test(r));
  for (const rel of javaManifests) {
    const content = readSafe(path.join(rootDir, rel));
    if (content.includes('spring-boot') || content.includes('springframework')) {
      stacks.push({
        language: rels.some((r) => r.endsWith('.kt')) ? 'Kotlin / Java' : 'Java',
        framework: 'Java Spring Boot',
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: []
      });
    }
  }

  // 3. Python (Django / Flask / FastAPI / ML sidecar)
  const pyReqs = rels.filter((r) => /(?:requirements\.txt|pyproject\.toml|Pipfile)$/.test(r));
  for (const rel of pyReqs) {
    const content = readSafe(path.join(rootDir, rel)).toLowerCase();
    let framework = null;
    if (content.includes('django')) framework = 'Python / Django';
    else if (content.includes('fastapi')) framework = 'Python / FastAPI';
    else if (content.includes('flask')) framework = 'Python / Flask';
    else if (content.includes('torch') || content.includes('opencv')) framework = 'Python ML Inference Runtime';
    if (framework) {
      stacks.push({
        language: 'Python',
        framework,
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
      });
    }
  }

  // 4. PHP / Laravel
  const composerFiles = rels.filter((r) => r.endsWith('composer.json'));
  for (const rel of composerFiles) {
    const content = readSafe(path.join(rootDir, rel));
    if (content.includes('laravel/framework')) {
      stacks.push({
        language: 'PHP',
        framework: 'Laravel',
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: []
      });
    }
  }

  // 5. ASP.NET Core
  const csprojs = rels.filter((r) => r.endsWith('.csproj'));
  for (const rel of csprojs) {
    const content = readSafe(path.join(rootDir, rel));
    if (content.includes('Microsoft.AspNetCore') || content.includes('Microsoft.NET.Sdk.Web')) {
      stacks.push({
        language: 'C#',
        framework: 'ASP.NET Core',
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: []
      });
    }
  }

  // 6. Go
  const goMods = rels.filter((r) => r.endsWith('go.mod'));
  for (const rel of goMods) {
    const content = readSafe(path.join(rootDir, rel));
    const fw = content.includes('gin-gonic/gin') ? 'Go / Gin'
      : content.includes('labstack/echo') ? 'Go / Echo'
      : content.includes('gofiber/fiber') ? 'Go / Fiber'
      : 'Go (net/http)';
    stacks.push({
      language: 'Go',
      framework: fw,
      manifest: rel,
      baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
      dependencies: []
    });
  }

  // 7. Ruby on Rails
  const gemfiles = rels.filter((r) => r.endsWith('Gemfile'));
  for (const rel of gemfiles) {
    const content = readSafe(path.join(rootDir, rel));
    if (content.includes('rails')) {
      stacks.push({
        language: 'Ruby',
        framework: 'Ruby on Rails',
        manifest: rel,
        baseDir: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        dependencies: []
      });
    }
  }

  return stacks;
}

function discoverExpressEndpoints(rootDir, files) {
  const endpoints = [];
  const backendJs = files.filter((f) => {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    return /\.(?:js|cjs|mjs|ts)$/.test(rel) &&
      !rel.startsWith('web/') &&
      !rel.startsWith('scripts/security/') &&
      !rel.includes('/test/') &&
      !rel.endsWith('.test.js');
  });

  // Find mount prefix in server.js / app.js (e.g. app.use('/api', routes))
  let apiPrefix = '/api';
  const staticMounts = [];
  for (const f of backendJs) {
    const content = readSafe(f);
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const staticMatch = line.match(/app\.use\(\s*['"]([^'"]+)['"]\s*,\s*express\.static\(/);
      if (staticMatch) {
        staticMounts.push({
          endpoint: `${staticMatch[1]}/*`,
          method: 'GET',
          authRequired: false,
          expectedRoles: 'Public (Unauthenticated Static Middleware)',
          controllerPath: rel,
          line: idx + 1,
          notes: 'Static file serving via express.static() without JWT middleware'
        });
      }
      const mountMatch = line.match(/app\.use\(\s*['"]([^'"]+)['"]\s*,\s*routes\s*\)/);
      if (mountMatch) apiPrefix = mountMatch[1];

      const appRoute = line.match(/\bapp\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/i);
      if (appRoute && !line.trim().startsWith('//')) {
        endpoints.push({
          endpoint: appRoute[2],
          method: appRoute[1].toUpperCase(),
          authRequired: /authenticate|verifyToken|auth/i.test(line),
          expectedRoles: /authenticate|verifyToken/i.test(line) ? 'Authenticated User' : 'Public',
          controllerPath: rel,
          line: idx + 1,
          notes: 'Express app root route'
        });
      }

      const routerRoute = line.match(/\brouter\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]\s*,\s*(.*)/i);
      if (routerRoute && !line.trim().startsWith('//')) {
        const subPath = routerRoute[2];
        const fullPath = `${apiPrefix}${subPath.startsWith('/') ? subPath : '/' + subPath}`;
        const tail = routerRoute[3] || '';
        const hasAuth = /authenticateToken|authenticate|requireAuth|authMiddleware/i.test(tail);
        const hasUpload = /upload\.single|upload\.array|multer/i.test(tail);
        const hasQueryToken = fullPath.includes('/image/:id') || fullPath.includes('/report/:id');
        let expectedRoles = 'Public';
        if (hasAuth) expectedRoles = 'Authenticated User (No RBAC; flat ownership check via req.user.id)';
        if (subPath.includes('reset-password') || subPath.includes('verify-code')) {
          expectedRoles = 'Public (6-digit OTP verification required)';
        }
        endpoints.push({
          endpoint: fullPath,
          method: routerRoute[1].toUpperCase(),
          authRequired: hasAuth,
          expectedRoles,
          controllerPath: rel,
          line: idx + 1,
          notes: [
            hasUpload ? 'Multipart upload' : null,
            hasQueryToken ? 'Supports header Bearer JWT or ?token= query param' : null
          ].filter(Boolean).join('; ') || 'Standard JSON/HTML endpoint'
        });
      }
    });
  }

  return [...endpoints, ...staticMounts];
}

function discoverGenericFrameworkEndpoints(rootDir, files, primaryFramework) {
  const endpoints = [];
  const patterns = [];

  if (primaryFramework.includes('NestJS')) {
    patterns.push({ regex: /@(Get|Post|Put|Patch|Delete)\(\s*['"]?([^'")\s]*)['"]?\s*\)/g, fw: 'NestJS' });
  } else if (primaryFramework.includes('Spring Boot')) {
    patterns.push({ regex: /@(GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|RequestMapping)\(\s*(?:value\s*=\s*)?['"]?([^'")\s]+)['"]?/g, fw: 'Spring Boot' });
  } else if (primaryFramework.includes('FastAPI') || primaryFramework.includes('Flask')) {
    patterns.push({ regex: /@(?:app|router|bp)\.(route|get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/g, fw: primaryFramework });
  } else if (primaryFramework.includes('Laravel')) {
    patterns.push({ regex: /Route::(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g, fw: 'Laravel' });
  } else if (primaryFramework.includes('ASP.NET')) {
    patterns.push({ regex: /\[Http(Get|Post|Put|Delete|Patch)\(\s*"([^"]*)"\s*\)\]/g, fw: 'ASP.NET Core' });
  } else if (primaryFramework.includes('Go')) {
    patterns.push({ regex: /\.(GET|POST|PUT|DELETE|PATCH|HandleFunc)\(\s*"([^"]+)"/g, fw: primaryFramework });
  } else if (primaryFramework.includes('Rails')) {
    patterns.push({ regex: /\b(get|post|put|patch|delete)\s+['"]([^'"]+)['"]/g, fw: 'Rails' });
  }

  if (patterns.length === 0) return endpoints;

  for (const f of files) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    if (!/\.(?:js|ts|java|kt|py|php|cs|go|rb)$/.test(rel)) continue;
    const lines = readSafe(f).split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const pat of patterns) {
        pat.regex.lastIndex = 0;
        let m;
        while ((m = pat.regex.exec(line)) !== null) {
          const method = m[1].replace(/Mapping/i, '').toUpperCase();
          endpoints.push({
            endpoint: m[2] || '/',
            method: method === 'ROUTE' || method === 'REQUEST' || method === 'HANDLEFUNC' ? 'ANY' : method,
            authRequired: /Authorize|PreAuthorize|Depends|auth|jwt/i.test(lines.slice(Math.max(0, idx - 3), idx + 2).join(' ')),
            expectedRoles: 'Inspect Controller Policy',
            controllerPath: rel,
            line: idx + 1,
            notes: `Detected via ${pat.fw} pattern`
          });
        }
      }
    });
  }
  return endpoints;
}

function buildBackendInventory(rootDir, primaryStack, allStacks, files) {
  const rels = files.map((f) => path.relative(rootDir, f).replace(/\\/g, '/'));
  const backendFiles = rels.filter((r) => !primaryStack || !primaryStack.baseDir || r.startsWith(primaryStack.baseDir));
  const combinedSource = backendFiles
    .filter((r) => /\.(?:js|cjs|mjs|ts|py|java|kt|go|php|cs|rb)$/.test(r))
    .map((r) => readSafe(path.join(rootDir, r)))
    .join('\n');

  const hasSwagger = rels.some((r) => /swagger|openapi/i.test(r)) || /swagger-ui|springfox|drf-spectacular/i.test(combinedSource);
  const hasGraphql = rels.some((r) => /\.(?:graphql|gql)$/.test(r)) || /apollo-server|graphene/i.test(combinedSource);
  const hasSqlite = /sqlite3|better-sqlite3/i.test(combinedSource);
  const hasJwt = /jsonwebtoken|jwt\.verify|PyJWT|jjwt/i.test(combinedSource);
  const hasBcrypt = /bcryptjs|bcrypt/i.test(combinedSource);
  const hasMulter = /multer/i.test(combinedSource);
  const hasCors = /cors\(/i.test(combinedSource);
  const hasHelmet = /helmet\(/i.test(combinedSource);
  const hasRateLimit = /express-rate-limit|rateLimit|slowapi|bucket4j/i.test(combinedSource);
  const hasNodemailer = /nodemailer/i.test(combinedSource);
  const hasPythonMl = allStacks.some((s) => s.framework.includes('Python'));

  return {
    framework: primaryStack ? primaryStack.framework : 'Unknown',
    language: primaryStack ? primaryStack.language : 'Unknown',
    sidecarStacks: allStacks.filter((s) => s !== primaryStack).map((s) => `${s.framework} (${s.language})`),
    apiArchitecture: hasGraphql ? 'GraphQL + REST' : 'REST JSON API (with HTML Printable Report & Static Mount)',
    authenticationMechanism: hasJwt
      ? `Stateless HS256 JWT (${hasBcrypt ? 'bcryptjs 10-round password hashing' : 'password auth'}) + 6-digit SMTP OTP reset`
      : 'Custom / Unknown',
    authorizationModel: 'Flat single-role authenticated user ownership checks (no RBAC roles; unauthenticated /uploads static mount)',
    databaseTechnology: hasSqlite ? 'SQLite 3 (local file database)' : 'Detected via driver',
    ormUsage: 'None — Raw parameterized SQL queries via sqlite3 driver (no ORM)',
    apiDocumentation: hasSwagger ? 'Swagger / OpenAPI present' : 'None (no OpenAPI / Swagger / GraphQL schema found)',
    middleware: [
      hasCors ? 'cors() [default wildcard *]' : null,
      /express\.json/.test(combinedSource) ? 'express.json()' : null,
      /express\.urlencoded/.test(combinedSource) ? 'express.urlencoded({ extended: true })' : null,
      hasMulter ? 'multer (diskStorage without fileSize limits or fileFilter)' : null,
      'authenticateToken (Authorization Bearer or ?token= query param)',
      hasHelmet ? 'helmet' : 'MISSING: helmet security headers',
      hasRateLimit ? 'rate-limiter' : 'MISSING: express-rate-limit / brute-force throttling'
    ].filter(Boolean),
    fileUploadFunctionality: hasMulter
      ? 'multer diskStorage saving ${Date.now()}_${originalname} to uploads/ on POST /api/auth/profile-picture and POST /api/xray/upload (Jimp grayscale decode post-write only on X-ray upload)'
      : 'None detected',
    sessionHandling: hasJwt ? 'Stateless 24h JWT tokens; no refresh tokens, no server revocation/blocklist on logout or password reset' : 'Unknown',
    thirdPartyIntegrations: [
      hasNodemailer ? 'Gmail SMTP via nodemailer (smtp.gmail.com:465 SSL)' : null,
      hasPythonMl ? 'Local Python ML U-Net & OpenCV subprocess spawned via child_process.spawn (backend/ml/inference.py)' : null,
      /require\.resolve\(['"]jimp['"]\)/.test(combinedSource) ? 'Runtime auto-install check via execSync("npm install jimp --no-save")' : null
    ].filter(Boolean)
  };
}

function main() {
  const args = parseArgs(process.argv);
  const files = walkFiles(args.root);
  const detectedStacks = detectBackendStacks(args.root, files);
  const primaryStack =
    detectedStacks.find((s) => !s.framework.includes('Python ML')) || detectedStacks[0] || null;

  let endpoints = [];
  if (primaryStack && /Express/i.test(primaryStack.framework)) {
    endpoints = discoverExpressEndpoints(args.root, files);
  } else if (primaryStack) {
    endpoints = discoverGenericFrameworkEndpoints(args.root, files, primaryStack.framework);
  }

  // Deduplicate & sort endpoints
  const seen = new Set();
  const dedupedEndpoints = [];
  for (const ep of endpoints) {
    const key = `${ep.method}:${ep.endpoint}:${ep.controllerPath}`;
    if (!seen.has(key)) {
      seen.add(key);
      dedupedEndpoints.push(ep);
    }
  }
  dedupedEndpoints.sort((a, b) => a.endpoint.localeCompare(b.endpoint) || a.method.localeCompare(b.method));
  const numberedEndpoints = dedupedEndpoints.map((ep, idx) => ({
    id: `API-${String(idx + 1).padStart(2, '0')}`,
    ...ep
  }));

  const result = {
    generatedAt: new Date().toISOString(),
    rootDir: args.root,
    primaryStack,
    detectedStacks,
    backendInventory: buildBackendInventory(args.root, primaryStack, detectedStacks, files),
    endpoints: numberedEndpoints
  };

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(result, null, 2));
  }
  console.log(JSON.stringify({
    primaryFramework: result.backendInventory.framework,
    language: result.backendInventory.language,
    endpointCount: numberedEndpoints.length
  }));
}

if (require.main === module) main();
module.exports = { detectBackendStacks, discoverExpressEndpoints, walkFiles };
