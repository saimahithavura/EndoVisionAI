const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const db = require('./db');
let nodemailer;
try {
  nodemailer = require('nodemailer');
} catch (err) {
  console.warn("nodemailer is not installed. Please run 'npm install' in the backend folder.");
}

let Jimp;
try {
  Jimp = require('jimp');
} catch (err) {
  console.warn("Jimp is not installed. Image validation will be bypassed or fail. Run 'npm install jimp'.");
}

const JWT_SECRET = (process.env.JWT_SECRET || '').trim();
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable must be configured.');
}

const uploadsRoot = process.env.ENDOVISION_UPLOADS_DIR
  ? path.resolve(process.env.ENDOVISION_UPLOADS_DIR)
  : path.resolve(__dirname, 'uploads');

function resolvePythonBin() {
  const configured = (process.env.PYTHON_BIN || '').trim();
  if (!configured) {
    const defaultVenv = path.join(
      __dirname,
      'ml',
      'venv',
      process.platform === 'win32' ? 'Scripts' : 'bin',
      process.platform === 'win32' ? 'python.exe' : 'python'
    );
    return fs.existsSync(defaultVenv) ? defaultVenv : 'python';
  }
  if (path.isAbsolute(configured)) {
    return configured;
  }
  if (configured.includes(path.sep) || configured.includes('/')) {
    return path.resolve(__dirname, configured);
  }
  return configured;
}

function getMlScriptPath() {
  return process.env.ML_SCRIPT_PATH
    ? path.resolve(process.env.ML_SCRIPT_PATH)
    : path.join(__dirname, 'ml', 'inference.py');
}

function getMlTimeoutMs() {
  return Number(process.env.ML_TIMEOUT_MS) > 0 ? Number(process.env.ML_TIMEOUT_MS) : 120000;
}

function checkPythonHealth() {
  return new Promise((resolve) => {
    const pythonBin = resolvePythonBin();
    const mlScriptPath = getMlScriptPath();
    const scriptExists = fs.existsSync(mlScriptPath);
    const timeoutMs = Math.min(getMlTimeoutMs(), 5000);

    const isExplicitPath = path.isAbsolute(pythonBin) || pythonBin.includes(path.sep) || pythonBin.includes('/');
    if (isExplicitPath && !fs.existsSync(pythonBin)) {
      return resolve({
        ok: false,
        status: 'unavailable',
        pythonBin,
        scriptExists,
        mlScriptPath,
        error: 'Configured Python executable was not found on disk.'
      });
    }

    let settled = false;
    let stdout = '';
    let stderr = '';

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(payload);
    };

    let proc;
    try {
      proc = spawn(pythonBin, [
        '-c',
        'import sys, json; print(json.dumps({"executable": sys.executable, "version": sys.version.split()[0]}))'
      ]);
    } catch (err) {
      return finish({
        ok: false,
        status: 'unavailable',
        pythonBin,
        scriptExists,
        mlScriptPath,
        error: `Failed to invoke Python runtime: ${err.message}`
      });
    }

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch (_) {
        try {
          proc.kill();
        } catch (_) { }
      }
      finish({
        ok: false,
        status: 'unavailable',
        pythonBin,
        scriptExists,
        mlScriptPath,
        error: `Python health check timed out after ${timeoutMs}ms.`
      });
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      finish({
        ok: false,
        status: 'unavailable',
        pythonBin,
        scriptExists,
        mlScriptPath,
        error: `Failed to start Python runtime: ${err.message}`
      });
    });

    proc.on('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        return finish({
          ok: false,
          status: 'unavailable',
          pythonBin,
          scriptExists,
          mlScriptPath,
          error: (stderr || stdout || `Python exited with code ${code}`).trim()
        });
      }

      try {
        const info = JSON.parse(stdout.trim());
        const ok = Boolean(info && info.version && scriptExists);
        finish({
          ok,
          status: ok ? 'ok' : 'degraded',
          pythonBin,
          executable: info.executable || pythonBin,
          version: info.version || null,
          scriptExists,
          mlScriptPath,
          ...(ok ? {} : { error: 'ML inference script not found at configured path.' })
        });
      } catch (parseErr) {
        finish({
          ok: false,
          status: 'unavailable',
          pythonBin,
          scriptExists,
          mlScriptPath,
          error: `Unexpected Python health output: ${parseErr.message}`
        });
      }
    });
  });
}

function deleteFileSafe(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (unlinkErr) {
    console.error('Failed to delete uploaded file:', filePath, unlinkErr);
  }
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function internalError(res, label, err) {
  console.error(label, err && err.message ? err.message : err);
  return res.status(500).json({ error: 'An internal server error occurred.' });
}

function hashOtp(email, code) {
  return crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`otp:${String(email).trim().toLowerCase()}:${String(code).trim()}`)
    .digest('hex');
}

function signJwtForUser(userId, tokenVersion = 0) {
  return jwt.sign({ id: userId, tv: Number(tokenVersion) || 0 }, JWT_SECRET, {
    expiresIn: '24h',
    algorithm: 'HS256'
  });
}

function buildSignedAvatarUrl(userId, storedPath) {
  if (!storedPath || typeof storedPath !== 'string') return null;
  if (storedPath.startsWith('data:') || storedPath.startsWith('/api/auth/avatar/')) {
    return storedPath;
  }
  const cleanRel = storedPath.split('?')[0];
  const fileParam = cleanRel.includes('=')
    ? cleanRel
    : path.basename(cleanRel.replace(/^\/+/, ''));
  if (!fileParam) return null;
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`avatar:${userId}:${fileParam}:${exp}`)
    .digest('hex');
  return `/api/auth/avatar/${userId}?file=${encodeURIComponent(fileParam)}&exp=${exp}&sig=${sig}`;
}

function verifyAvatarSignature(userId, fileParam, expStr, sigHex) {
  const exp = Number(expStr);
  if (!fileParam || !sigHex || !Number.isFinite(exp) || Date.now() > exp) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`avatar:${userId}:${fileParam}:${exp}`)
    .digest('hex');
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(String(sigHex), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseDiagnosesSafe(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function parseJsonObjectSafe(raw) {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function isExperimentalDiagnosisEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const status = String(entry.status || '').trim().toLowerCase();
  const finding = String(entry.finding || '').trim().toLowerCase();
  return (
    status === 'experimental' ||
    finding === 'separated instrument segmentation' ||
    finding.includes('experimental instrument segmentation')
  );
}

function filterClinicalDiagnoses(diagnoses) {
  if (!Array.isArray(diagnoses)) return [];
  return diagnoses.filter((entry) => !isExperimentalDiagnosisEntry(entry));
}

const imageQualityCache = new Map();

function isPathInsideDir(targetPath, baseDir) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedBase = path.resolve(baseDir);
  return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function resolveExistingFilePath(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const baseName = path.basename(imageUrl.split('?')[0].replace(/^\/+/, ''));
  if (!baseName || baseName === '.' || baseName === '..') return null;
  const candidateRoots = [uploadsRoot, path.join(__dirname, 'uploads')];
  for (const rootDir of candidateRoots) {
    const candidate = path.join(rootDir, baseName);
    if (isPathInsideDir(candidate, rootDir) && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function computeImageQualityFromJimp(image) {
  const width = image.bitmap.width;
  const height = image.bitmap.height;
  const total = width * height;
  if (!width || !height || !total) return null;

  const gray = new Float64Array(total);
  const hist = new Uint32Array(256);
  let sum = 0;
  let underCount = 0;
  let overCount = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = image.bitmap.data[idx];
    const g = image.bitmap.data[idx + 1];
    const b = image.bitmap.data[idx + 2];
    const v = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = v;
    hist[Math.min(255, Math.max(0, v))]++;
    sum += v;
    if (v < 15) underCount++;
    if (v > 240) overCount++;
  }

  const brightnessMean = Number((sum / total).toFixed(2));
  let varSum = 0;
  for (let i = 0; i < total; i++) {
    const d = gray[i] - brightnessMean;
    varSum += d * d;
  }
  const contrastStd = Number(Math.sqrt(varSum / total).toFixed(2));

  // Compute Laplacian variance matching OpenCV BORDER_REFLECT_101
  const reflect101 = (coord, limit) => {
    if (limit <= 1) return 0;
    if (coord < 0) return -coord;
    if (coord >= limit) return 2 * limit - coord - 2;
    return coord;
  };
  let lapSum = 0;
  let lapSqSum = 0;
  for (let y = 0; y < height; y++) {
    const yUp = reflect101(y - 1, height);
    const yDn = reflect101(y + 1, height);
    for (let x = 0; x < width; x++) {
      const xLt = reflect101(x - 1, width);
      const xRt = reflect101(x + 1, width);
      const center = gray[y * width + x];
      const lap =
        gray[yUp * width + x] +
        gray[yDn * width + x] +
        gray[y * width + xLt] +
        gray[y * width + xRt] -
        4 * center;
      lapSum += lap;
      lapSqSum += lap * lap;
    }
  }
  const lapMean = lapSum / total;
  const laplacianVariance = Number(Math.max(0, lapSqSum / total - lapMean * lapMean).toFixed(2));

  const underexposedPercent = Number(((100.0 * underCount) / total).toFixed(2));
  const overexposedPercent = Number(((100.0 * overCount) / total).toFixed(2));

  const findPercentile = (pct) => {
    const target = pct * (total - 1);
    let cumulative = 0;
    for (let v = 0; v < 256; v++) {
      cumulative += hist[v];
      if (cumulative > target) return v;
    }
    return 255;
  };
  const dynamicRange = Number(Math.max(0, findPercentile(0.95) - findPercentile(0.05)).toFixed(2));

  let exposureStatus = 'Balanced Exposure';
  if (underexposedPercent > 25.0 && overexposedPercent > 15.0) {
    exposureStatus = 'High Clipping';
  } else if (underexposedPercent > 20.0 || brightnessMean < 65.0) {
    exposureStatus = 'Underexposed / Dark';
  } else if (overexposedPercent > 20.0 || brightnessMean > 200.0) {
    exposureStatus = 'Overexposed / Bright';
  } else if (underexposedPercent > 12.0) {
    exposureStatus = 'Mild Underexposure';
  } else if (overexposedPercent > 12.0) {
    exposureStatus = 'Mild Overexposure';
  }

  const minDim = Math.min(width, height);
  let rating = 'Moderate';
  if (
    minDim < 256 ||
    laplacianVariance < 25.0 ||
    contrastStd < 20.0 ||
    brightnessMean < 45.0 ||
    brightnessMean > 220.0 ||
    underexposedPercent > 35.0 ||
    overexposedPercent > 35.0
  ) {
    rating = 'Poor';
  } else if (
    minDim >= 384 &&
    laplacianVariance >= 80.0 &&
    contrastStd >= 35.0 &&
    brightnessMean >= 75.0 &&
    brightnessMean <= 190.0 &&
    underexposedPercent <= 15.0 &&
    overexposedPercent <= 15.0
  ) {
    rating = 'Good';
  }

  const resolution = `${width} × ${height}`;
  const summary = `${rating} — Sharpness ${laplacianVariance.toFixed(1)}, Contrast ${contrastStd.toFixed(1)} (${exposureStatus})`;

  return {
    rating,
    summary,
    resolution,
    width,
    height,
    laplacianVariance,
    brightnessMean,
    contrastStd,
    underexposedPercent,
    overexposedPercent,
    dynamicRange,
    exposureStatus
  };
}

async function recoverImageQualityFromPath(filePath) {
  if (!filePath || !Jimp || !fs.existsSync(filePath)) return null;
  try {
    const stat = fs.statSync(filePath);
    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    if (imageQualityCache.has(cacheKey)) {
      return imageQualityCache.get(cacheKey);
    }
    const image = await Jimp.read(filePath);
    const quality = computeImageQualityFromJimp(image);
    imageQualityCache.set(cacheKey, quality);
    return quality;
  } catch (err) {
    return null;
  }
}

function getCachedImageQuality(imageUrl) {
  const filePath = resolveExistingFilePath(imageUrl);
  if (!filePath) return null;
  try {
    const stat = fs.statSync(filePath);
    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    return imageQualityCache.get(cacheKey) || null;
  } catch (_) {
    return null;
  }
}

async function ensureImageQualityForRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0 || !Jimp) return;
  for (const row of rows) {
    const storedSeg = parseJsonObjectSafe(row && row.experimentalSegmentation);
    if (storedSeg && storedSeg.imageQuality) continue;
    const filePath = resolveExistingFilePath(row && row.imageUrl);
    if (filePath) {
      await recoverImageQualityFromPath(filePath);
    }
  }
}

function deriveExistingOverlayRelPath(imageUrl, explicitOverlayUrl) {
  if (explicitOverlayUrl) return explicitOverlayUrl;
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const baseName = path.basename(imageUrl.replace(/^\/+/, ''));
  if (!baseName) return null;
  const stem = path.basename(baseName, path.extname(baseName));
  const candidateName = `${stem}_overlay.png`;
  const possiblePaths = [
    path.join(uploadsRoot, candidateName),
    path.join(__dirname, 'uploads', candidateName)
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return `/uploads/${candidateName}`;
    }
  }
  return null;
}

function extractLegacyExperimentalSegmentation(row, rawDiagnoses, resolvedOverlayUrl) {
  const storedSeg = parseJsonObjectSafe(row.experimentalSegmentation);
  const expEntry = Array.isArray(rawDiagnoses) ? rawDiagnoses.find(isExperimentalDiagnosisEntry) : null;
  const isLegacyBadge = String(row.badgeText || '').trim() === 'Experimental Instrument Segmentation';

  let maxProb = typeof row.maxProbability === 'number' ? row.maxProbability : null;
  if (maxProb === null && storedSeg && typeof storedSeg.maxProbability === 'number') {
    maxProb = storedSeg.maxProbability;
  }
  if (maxProb === null && expEntry && typeof expEntry.details === 'string') {
    const m = expEntry.details.match(/Maximum pixel probability:\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (m) {
      const parsed = Number(m[1]);
      if (!Number.isNaN(parsed)) maxProb = parsed;
    }
  }

  let maskPixels = storedSeg && typeof storedSeg.maskPixels === 'number' ? storedSeg.maskPixels : undefined;
  if (maskPixels === undefined && expEntry && typeof expEntry.details === 'string') {
    const pxMatch = expEntry.details.match(/Predicted mask pixels:\s*([0-9]+)/i);
    if (pxMatch) {
      maskPixels = Number(pxMatch[1]);
    }
  }

  if (!storedSeg && !expEntry && !isLegacyBadge && maxProb === null && !resolvedOverlayUrl) {
    return { maxProbability: null, experimentalSegmentation: null };
  }

  const inputSize = (storedSeg && storedSeg.inputSize) || 384;
  let maskCoveragePercent = storedSeg && typeof storedSeg.maskCoveragePercent === 'number'
    ? storedSeg.maskCoveragePercent
    : undefined;
  if (maskCoveragePercent === undefined && typeof maskPixels === 'number' && inputSize > 0) {
    maskCoveragePercent = Number(((100.0 * maskPixels) / (inputSize * inputSize)).toFixed(4));
  }

  const normalizedSeg = {
    model: (storedSeg && storedSeg.model) || 'UNet (Experimental)',
    target: (storedSeg && storedSeg.target) || (expEntry && expEntry.finding) || 'Separated instrument segmentation',
    status: (storedSeg && storedSeg.status) || 'Experimental',
    overlayFilename: (storedSeg && storedSeg.overlayFilename) || undefined,
    overlayUrl: resolvedOverlayUrl || null,
    inputSize,
    ...(maskPixels !== undefined ? { maskPixels } : {}),
    ...(maskCoveragePercent !== undefined ? { maskCoveragePercent } : {}),
    ...(storedSeg && typeof storedSeg.regionCount === 'number' ? { regionCount: storedSeg.regionCount } : {}),
    ...(storedSeg && typeof storedSeg.largestRegionPixels === 'number' ? { largestRegionPixels: storedSeg.largestRegionPixels } : {}),
    maxProbability: maxProb,
    ...(storedSeg && (storedSeg.meanMaskProbability === null || typeof storedSeg.meanMaskProbability === 'number')
      ? { meanMaskProbability: storedSeg.meanMaskProbability }
      : {}),
    ...(storedSeg && storedSeg.toothAxis !== undefined ? { toothAxis: storedSeg.toothAxis } : {}),
    ...(storedSeg && storedSeg.imageQuality ? { imageQuality: storedSeg.imageQuality } : {}),
    disclaimer:
      (storedSeg && storedSeg.disclaimer) ||
      (expEntry && expEntry.details) ||
      'Experimental U-Net pixel segmentation output. Not diagnostic confidence or a confirmed clinical diagnosis.'
  };

  return { maxProbability: maxProb, experimentalSegmentation: normalizedSeg };
}

function normalizeClinicalBadge(badgeText, riskLevel) {
  if (badgeText === 'Experimental Instrument Segmentation') {
    return 'Clinical Diagnosis Pending';
  }
  if (!badgeText && riskLevel === 'Pending') {
    return 'Clinical Diagnosis Pending';
  }
  return badgeText || 'Pending';
}

function normalizeClinicalConfidence(confidence, riskLevel, badgeText) {
  const upperRisk = String(riskLevel || '').toUpperCase();
  const upperBadge = String(badgeText || '').toUpperCase();
  if (
    confidence === null ||
    confidence === undefined ||
    Number(confidence) <= 0 ||
    upperRisk === 'PENDING' ||
    upperRisk === 'UNKNOWN' ||
    upperBadge === 'ANALYSIS FAILED' ||
    upperBadge === 'AI ERROR' ||
    upperBadge === 'CLINICAL DIAGNOSIS PENDING' ||
    upperBadge === 'EXPERIMENTAL INSTRUMENT SEGMENTATION' ||
    upperBadge === 'PENDING'
  ) {
    return null;
  }
  return Number(confidence);
}

function buildAuthenticatedImagePath(recordId, variant) {
  return `/api/xray/image/${recordId}?variant=${variant}`;
}

function formatAnalysisRecordForApi(r, options = {}) {
  const includeImageData = Boolean(options.includeImageData);
  const rawDiagnoses = parseDiagnosesSafe(r.diagnoses);
  const clinicalDiagnoses = filterClinicalDiagnoses(rawDiagnoses);
  const overlayRel = deriveExistingOverlayRelPath(r.imageUrl, r.overlayUrl);
  const hasOriginalFile = Boolean(resolveExistingFilePath(r.imageUrl));
  const hasOverlayFile = Boolean(overlayRel && resolveExistingFilePath(overlayRel));

  const resolvedImageUrl = includeImageData
    ? resolveImageData(r.imageUrl)
    : (hasOriginalFile
      ? buildAuthenticatedImagePath(r.id, 'original')
      : resolveImageData(null));

  const resolvedOverlayUrl = includeImageData
    ? (overlayRel ? resolveImageData(overlayRel) : null)
    : (hasOverlayFile ? buildAuthenticatedImagePath(r.id, 'overlay') : null);

  const { maxProbability, experimentalSegmentation } = extractLegacyExperimentalSegmentation(
    r,
    rawDiagnoses,
    resolvedOverlayUrl
  );
  const recoveredQuality =
    (experimentalSegmentation && experimentalSegmentation.imageQuality) ||
    getCachedImageQuality(r.imageUrl);
  const finalExpSeg = experimentalSegmentation
    ? {
      ...experimentalSegmentation,
      overlayUrl: resolvedOverlayUrl,
      ...(recoveredQuality && !experimentalSegmentation.imageQuality ? { imageQuality: recoveredQuality } : {})
    }
    : null;
  const normalizedBadge = normalizeClinicalBadge(r.badgeText, r.riskLevel);
  const normalizedConfidence = normalizeClinicalConfidence(r.confidence, r.riskLevel, r.badgeText);

  return {
    ...r,
    toothInfo: formatToothLabel(r.toothInfo),
    badgeText: normalizedBadge,
    confidence: normalizedConfidence,
    imageUrl: resolvedImageUrl,
    overlayUrl: resolvedOverlayUrl,
    maxProbability,
    imageQuality: recoveredQuality || null,
    experimentalSegmentation: finalExpSeg,
    isCorrect: !!r.isCorrect,
    diagnoses: clinicalDiagnoses
  };
}

// Rate Limiters
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' }
});

const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many upload requests. Please try again later.' }
});

// Configure Multer for X-ray & Profile Image Uploads
const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(uploadsRoot)) {
      fs.mkdirSync(uploadsRoot, { recursive: true });
    }
    cb(null, uploadsRoot);
  },
  filename: (req, file, cb) => {
    const rawExt = path.extname(String(file.originalname || '')).toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : '.png';
    cb(null, `${Date.now()}_${crypto.randomUUID()}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max upload
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_IMAGE_EXTS.has(ext) || (mime && mime !== 'application/octet-stream' && (!mime.startsWith('image/') || mime.includes('svg')))) {
      return cb(new Error('Unsupported file type. Only PNG, JPG, JPEG, WEBP, BMP, and GIF images are allowed.'));
    }
    return cb(null, true);
  }
});

function verifyJwtAgainstDb(token, req, res, next) {
  jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }, (err, payload) => {
    if (err || !payload || !payload.id) {
      return res.status(403).json({ error: 'Token is invalid or expired' });
    }
    db.get(
      'SELECT id, COALESCE(tokenVersion, 0) as tokenVersion FROM users WHERE id = ?',
      [payload.id],
      (dbErr, userRow) => {
        if (dbErr) return internalError(res, 'JWT verification DB error:', dbErr);
        if (!userRow || (Number(payload.tv) || 0) !== (Number(userRow.tokenVersion) || 0)) {
          return res.status(403).json({ error: 'Token is invalid or expired' });
        }
        req.user = payload;
        next();
      }
    );
  });
}

// Middleware to Authenticate Bearer JWT token (header only — never URL query string)
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  return verifyJwtAgainstDb(token, req, res, next);
}

// Scoped Media/Report Authentication (Bearer header preferred; read-only media/report routes may use ?token= with strict referrer/cache suppression)
function authenticateMediaAccess(req, res, next) {
  const authHeader = req.headers['authorization'];
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const queryToken = !headerToken && typeof req.query.token === 'string' ? req.query.token.trim() : null;
  const token = headerToken || queryToken;

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }
  if (queryToken) {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'private, no-store');
  }

  return verifyJwtAgainstDb(token, req, res, next);
}

// Helper to resolve an image to a Base64 URI so it always renders perfectly across ports
function resolveImageData(imageUrl) {
  try {
    const defaultSVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="100%" height="100%" fill="%230f172a"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="24" font-family="sans-serif" fill="%2364748b">Dental Radiograph</text></svg>`;

    if (imageUrl) {
      const cleanRel = (imageUrl || '').replace(/^\/+/, '');
      const possiblePaths = [
        path.join(uploadsRoot, path.basename(cleanRel)),
        path.join(__dirname, cleanRel),
        path.join(__dirname, '..', cleanRel)
      ];
      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          const rawExt = path.extname(p).toLowerCase().replace('.', '') || 'png';
          const mimeExt = rawExt === 'jpg' ? 'jpeg' : rawExt;
          const base64Str = fs.readFileSync(p).toString('base64');
          return `data:image/${mimeExt};base64,${base64Str}`;
        }
      }
    }

    return defaultSVG;
  } catch (err) {
    console.error('Error resolving image data:', err);
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="%23000"/></svg>`;
  }
}

const formatToothLabel = (t) => (!t || t.includes('Auto-identified')) ? 'Pending Identification' : t;


// --- AUTHENTICATION ROUTES ---

// Sign Up
router.post('/auth/register', async (req, res) => {
  const { email, password, name, age, gender, phone, hospital, specialization, experience } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    db.run(
      'INSERT INTO users (email, password, tokenVersion) VALUES (?, ?, 0)',
      [normalizedEmail, hashedPassword],
      function (err) {
        if (err) {
          if (err.message && err.message.includes('UNIQUE')) {
            return res.status(400).json({ error: 'Email already registered' });
          }
          return internalError(res, 'Register DB error:', err);
        }

        const userId = this.lastID;

        // Create initial Profile
        db.run(
          `INSERT INTO profiles (userId, name, age, gender, phone, hospital, specialization, experience)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [userId, name || 'Doctor', age || '', gender || '', phone || '', hospital || '', specialization || '', experience || '']
        );

        // Create initial Settings
        db.run('INSERT INTO settings (userId) VALUES (?)', [userId]);

        // Add Welcome Notification
        db.run('INSERT INTO notifications (userId, text, type) VALUES (?, ?, ?)', [
          userId,
          'Welcome to EndoVision AI! Your workspace is ready.',
          'success'
        ]);

        const token = signJwtForUser(userId, 0);

        // Send Welcome Email
        const transporter = createTransporter();
        if (transporter) {
          transporter.sendMail({
            from: process.env.SMTP_FROM || '"EndoVision AI" <noreply@endovision.ai>',
            to: normalizedEmail,
            subject: 'Welcome to EndoVision AI',
            text: 'Your EndoVision AI account has been successfully created. Welcome to the platform.',
            html: '<h3>Welcome to EndoVision AI</h3><p>Your account has been successfully created.</p>'
          }).catch(mailErr => console.error('Failed to send welcome email:', mailErr.message));
        }

        res.json({ token, userId, email: normalizedEmail });
      }
    );
  } catch (err) {
    return internalError(res, 'Register error:', err);
  }
});

// Login (rate-limited + uniform response to prevent user enumeration)
router.post('/auth/login', authRateLimiter, (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  db.get('SELECT * FROM users WHERE LOWER(email) = ?', [normalizedEmail], async (err, user) => {
    if (err) return internalError(res, 'Login DB error:', err);
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(401).json({ error: 'Invalid email or password' });

    const token = signJwtForUser(user.id, user.tokenVersion || 0);
    res.json({ token, userId: user.id, email: user.email });
  });
});

// Logout (revoke active JWTs by incrementing tokenVersion)
router.post('/auth/logout', authenticateToken, (req, res) => {
  db.run(
    'UPDATE users SET tokenVersion = COALESCE(tokenVersion, 0) + 1 WHERE id = ?',
    [req.user.id],
    function (err) {
      if (err) return internalError(res, 'Logout error:', err);
      res.json({ message: 'Logged out successfully' });
    }
  );
});

// Get profile
router.get('/auth/me', authenticateToken, (req, res) => {
  db.get(
    `SELECT u.email, p.* FROM users u 
     LEFT JOIN profiles p ON u.id = p.userId 
     WHERE u.id = ?`,
    [req.user.id],
    (err, profile) => {
      if (err) return internalError(res, 'Profile fetch DB error:', err);
      if (!profile) return res.status(404).json({ error: 'Profile not found' });
      const signedAvatar = buildSignedAvatarUrl(req.user.id, profile.avatar);
      res.json({ ...profile, avatar: signedAvatar });
    }
  );
});

// Complete or Update Profile
router.post('/auth/profile', authenticateToken, (req, res) => {
  const { name, age, gender, phone, hospital, specialization, experience } = req.body;
  db.run(
    `INSERT INTO profiles (userId, name, age, gender, phone, hospital, specialization, experience)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET
      name = excluded.name,
      age = excluded.age,
      gender = excluded.gender,
      phone = excluded.phone,
      hospital = excluded.hospital,
      specialization = excluded.specialization,
      experience = excluded.experience`,
    [req.user.id, name, age, gender, phone, hospital, specialization, experience],
    function (err) {
      if (err) return internalError(res, 'Profile update DB error:', err);
      res.json({ message: 'Profile updated successfully' });
    }
  );
});

// Upload Profile Picture (validated raster image + HMAC signed URL)
router.post('/auth/profile-picture', authenticateToken, uploadRateLimiter, upload.single('avatar'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image provided.' });
  }

  // Validate raster image decoding cleanly with Jimp (blocks spoofed SVG/HTML payloads)
  if (Jimp) {
    try {
      await Jimp.read(req.file.path);
    } catch (decodeErr) {
      deleteFileSafe(req.file.path);
      return res.status(400).json({ error: 'Invalid image format or corrupted avatar file.' });
    }
  }

  const relativePath = `/uploads/${req.file.filename}`;
  db.get('SELECT avatar FROM profiles WHERE userId = ?', [req.user.id], (selErr, prev) => {
    db.run(
      'UPDATE profiles SET avatar = ? WHERE userId = ?',
      [relativePath, req.user.id],
      function (err) {
        if (err) {
          deleteFileSafe(req.file.path);
          return internalError(res, 'Failed to update avatar in DB:', err);
        }
        if (!selErr && prev && prev.avatar) {
          deleteFileSafe(resolveExistingFilePath(prev.avatar));
        }
        const signedAvatar = buildSignedAvatarUrl(req.user.id, relativePath);
        res.json({ avatar: signedAvatar });
      }
    );
  });
});

// Authenticated / HMAC-signed Avatar Streaming (replaces unauthenticated static /uploads)
router.get('/auth/avatar/:userId', (req, res) => {
  const userId = String(req.params.userId || '');
  if (!/^\d+$/.test(userId)) {
    return res.status(404).json({ error: 'Avatar not found' });
  }

  const fileParam = typeof req.query.file === 'string' ? req.query.file : '';
  const expParam = typeof req.query.exp === 'string' ? req.query.exp : '';
  const sigParam = typeof req.query.sig === 'string' ? req.query.sig : '';

  const finishServe = () => {
    db.get('SELECT avatar FROM profiles WHERE userId = ?', [Number(userId)], (err, row) => {
      if (err) return internalError(res, 'Avatar fetch error:', err);
      if (!row || !row.avatar) return res.status(404).json({ error: 'Avatar not found' });
      const absPath = resolveExistingFilePath(row.avatar);
      if (!absPath) return res.status(404).json({ error: 'Avatar file not found' });
      const ext = path.extname(absPath).toLowerCase();
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
        : ext === '.webp' ? 'image/webp'
          : ext === '.gif' ? 'image/gif'
            : 'image/png';
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.sendFile(path.resolve(absPath));
    });
  };

  const authHeader = req.headers['authorization'];
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (headerToken) {
    return verifyJwtAgainstDb(headerToken, req, res, () => {
      if (Number(req.user.id) !== Number(userId)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      return finishServe();
    });
  }

  if (verifyAvatarSignature(userId, fileParam, expParam, sigParam)) {
    return finishServe();
  }
  return res.status(401).json({ error: 'Authentication required' });
});

// Remove Profile Picture
router.delete('/auth/profile-picture', authenticateToken, (req, res) => {
  db.get('SELECT avatar FROM profiles WHERE userId = ?', [req.user.id], (selErr, prev) => {
    db.run(
      'UPDATE profiles SET avatar = NULL WHERE userId = ?',
      [req.user.id],
      function (err) {
        if (err) return internalError(res, 'Avatar delete DB error:', err);
        if (!selErr && prev && prev.avatar) {
          deleteFileSafe(resolveExistingFilePath(prev.avatar));
        }
        res.json({ message: 'Profile picture removed successfully' });
      }
    );
  });
});

// Email Transporter Setup (requires configured SMTP credentials)
const createTransporter = () => {
  if (!nodemailer || !process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

// Forgot Password - Send Code (rate-limited, CSPRNG, hashed OTP, uniform response)
router.post('/auth/forgot-password', authRateLimiter, (req, res) => {
  const { email } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return res.status(400).json({ error: 'Email is required' });

  const transporter = createTransporter();
  if (!transporter) {
    return res.status(503).json({ error: 'SMTP configuration is missing on the server.' });
  }

  db.get('SELECT id, email FROM users WHERE LOWER(email) = ?', [normalizedEmail], async (err, row) => {
    if (err) return internalError(res, 'Forgot password DB error:', err);
    if (!row) {
      return res.json({ message: 'If an account exists for that email, a verification code has been sent.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtp(row.email, code);
    const expiresAt = new Date(Date.now() + 10 * 60000).toISOString(); // 10 mins

    db.run('DELETE FROM verification_codes WHERE LOWER(email) = ?', [normalizedEmail], () => {
      db.run(
        'INSERT INTO verification_codes (email, code, attempts, expiresAt) VALUES (?, ?, 0, ?)',
        [row.email, codeHash, expiresAt],
        async (insErr) => {
          if (insErr) return internalError(res, 'Failed to save verification code:', insErr);
          try {
            await transporter.sendMail({
              from: process.env.SMTP_FROM || '"EndoVision AI" <noreply@endovision.ai>',
              to: row.email,
              subject: 'Password Reset Verification Code',
              text: `Your password reset verification code is: ${code}\nThis code will expire in 10 minutes.`,
              html: `<h3>EndoVision AI</h3><p>Your password reset verification code is: <strong>${escapeHtml(code)}</strong></p><p>This code will expire in 10 minutes.</p>`
            });
            res.json({ message: 'If an account exists for that email, a verification code has been sent.' });
          } catch (mailErr) {
            console.error('SMTP error:', mailErr.message);
            res.status(500).json({ error: 'Failed to send verification email. Please check SMTP configuration.' });
          }
        }
      );
    });
  });
});

// Verify Code (rate-limited + max 5 attempts lockout + constant-time hash comparison)
router.post('/auth/verify-code', authRateLimiter, (req, res) => {
  const { email, code } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !code) return res.status(400).json({ error: 'Email and code are required' });

  db.get(
    'SELECT * FROM verification_codes WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1',
    [normalizedEmail],
    (err, row) => {
      if (err) return internalError(res, 'Verify code DB error:', err);
      if (!row) return res.status(400).json({ error: 'Invalid verification code' });

      const now = new Date().toISOString();
      if (row.expiresAt < now || (row.attempts || 0) >= 5) {
        db.run('DELETE FROM verification_codes WHERE id = ?', [row.id]);
        return res.status(400).json({ error: 'Verification code has expired or exceeded attempt limit' });
      }

      const providedHash = Buffer.from(hashOtp(row.email, code), 'hex');
      const storedHash = Buffer.from(String(row.code || ''), 'hex');
      const matched = providedHash.length === storedHash.length && crypto.timingSafeEqual(providedHash, storedHash);
      if (!matched) {
        db.run('UPDATE verification_codes SET attempts = COALESCE(attempts, 0) + 1 WHERE id = ?', [row.id]);
        return res.status(400).json({ error: 'Invalid verification code' });
      }

      res.json({ message: 'Code verified successfully' });
    }
  );
});

// Reset Password (rate-limited + attempt limit + revokes active JWTs via tokenVersion increment)
router.post('/auth/reset-password', authRateLimiter, async (req, res) => {
  const { email, code, newPassword } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !code || !newPassword) {
    return res.status(400).json({ error: 'Email, code, and new password are required' });
  }
  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long' });
  }

  db.get(
    'SELECT * FROM verification_codes WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1',
    [normalizedEmail],
    async (err, row) => {
      if (err) return internalError(res, 'Reset password DB error:', err);
      if (!row) return res.status(400).json({ error: 'Invalid verification code' });

      const now = new Date().toISOString();
      if (row.expiresAt < now || (row.attempts || 0) >= 5) {
        db.run('DELETE FROM verification_codes WHERE id = ?', [row.id]);
        return res.status(400).json({ error: 'Verification code has expired or exceeded attempt limit' });
      }

      const providedHash = Buffer.from(hashOtp(row.email, code), 'hex');
      const storedHash = Buffer.from(String(row.code || ''), 'hex');
      const matched = providedHash.length === storedHash.length && crypto.timingSafeEqual(providedHash, storedHash);
      if (!matched) {
        db.run('UPDATE verification_codes SET attempts = COALESCE(attempts, 0) + 1 WHERE id = ?', [row.id]);
        return res.status(400).json({ error: 'Invalid verification code' });
      }

      try {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        db.run(
          'UPDATE users SET password = ?, tokenVersion = COALESCE(tokenVersion, 0) + 1 WHERE LOWER(email) = ?',
          [hashedPassword, normalizedEmail],
          function (updateErr) {
            if (updateErr) return internalError(res, 'Reset password update DB error:', updateErr);

            db.run('DELETE FROM verification_codes WHERE LOWER(email) = ?', [normalizedEmail]);

            const transporter = createTransporter();
            if (transporter) {
              transporter.sendMail({
                from: process.env.SMTP_FROM || '"EndoVision AI" <noreply@endovision.ai>',
                to: row.email,
                subject: 'Password Successfully Reset',
                text: 'Your EndoVision AI password has been successfully changed.',
                html: '<h3>Password Reset</h3><p>Your EndoVision AI password has been successfully changed.</p>'
              }).catch(mailErr => console.error('Failed to send reset success email:', mailErr.message));
            }

            res.json({ message: 'Password has been reset successfully' });
          }
        );
      } catch (hashErr) {
        return internalError(res, 'Reset password hash error:', hashErr);
      }
    }
  );
});

// --- SETTINGS ROUTES ---

// Get User Settings
router.get('/settings', authenticateToken, (req, res) => {
  db.get('SELECT * FROM settings WHERE userId = ?', [req.user.id], (err, row) => {
    if (err) return internalError(res, 'Settings fetch error:', err);
    if (!row) {
      // Create defaults if not exists
      db.run('INSERT INTO settings (userId) VALUES (?)', [req.user.id], () => {
        res.json({ userId: req.user.id, notificationsEnabled: 1, theme: 'default', language: 'en', toothSystem: 'FDI', aiThreshold: 75 });
      });
    } else {
      res.json(row);
    }
  });
});

// Update Settings
router.post('/settings', authenticateToken, (req, res) => {
  const { notificationsEnabled, theme, language, toothSystem, aiThreshold } = req.body;
  db.run(
    `INSERT INTO settings (userId, notificationsEnabled, theme, language, toothSystem, aiThreshold)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET
       notificationsEnabled = excluded.notificationsEnabled,
       theme = excluded.theme,
       language = excluded.language,
       toothSystem = excluded.toothSystem,
       aiThreshold = excluded.aiThreshold`,
    [
      req.user.id,
      notificationsEnabled !== undefined ? (notificationsEnabled ? 1 : 0) : 1,
      theme || 'default',
      language || 'en',
      toothSystem || 'FDI',
      aiThreshold !== undefined ? aiThreshold : 75
    ],
    function (err) {
      if (err) return internalError(res, 'Settings update error:', err);
      res.json({ message: 'Settings updated successfully' });
    }
  );
});

// --- NOTIFICATIONS ROUTES ---

// Get Notifications
router.get('/notifications', authenticateToken, (req, res) => {
  db.all('SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC', [req.user.id], (err, rows) => {
    if (err) return internalError(res, 'Notifications fetch error:', err);
    res.json(rows);
  });
});

// Mark Notification as Read
router.post('/notifications/read', authenticateToken, (req, res) => {
  const { id } = req.body;
  const sql = id
    ? 'UPDATE notifications SET read = 1 WHERE userId = ? AND id = ?'
    : 'UPDATE notifications SET read = 1 WHERE userId = ?';
  const params = id ? [req.user.id, id] : [req.user.id];

  db.run(sql, params, function (err) {
    if (err) return internalError(res, 'Notifications update error:', err);
    res.json({ message: 'Notifications marked as read' });
  });
});

// --- ANALYSIS & X-RAY UPLOADS ---

// Upload X-ray image and run AI simulation
router.post('/xray/upload', authenticateToken, uploadRateLimiter, upload.single('xray'), async (req, res) => {
  const patientId = req.body.patientId || Math.floor(1000 + Math.random() * 9000).toString();
  const relativePath = req.file ? `/uploads/${req.file.filename}` : null;

  if (!req.file) {
    return res.status(400).json({ error: 'No image provided.' });
  }

  // --- X-RAY VALIDATION (Heuristic: Grayscale Check) ---
  if (Jimp) {
    try {
      const image = await Jimp.read(req.file.path);
      // Downscale for faster processing
      image.resize(100, Jimp.AUTO);

      let colorScore = 0;
      image.scan(0, 0, image.bitmap.width, image.bitmap.height, function (x, y, idx) {
        const r = this.bitmap.data[idx];
        const g = this.bitmap.data[idx + 1];
        const b = this.bitmap.data[idx + 2];
        const avg = (r + g + b) / 3;
        colorScore += Math.abs(r - avg) + Math.abs(g - avg) + Math.abs(b - avg);
      });

      const avgColorDev = colorScore / (image.bitmap.width * image.bitmap.height);

      // If average RGB deviation > 15, it contains significant color (e.g. selfie, photo)
      if (avgColorDev > 15) {
        deleteFileSafe(req.file.path);
        return res.status(400).json({ error: 'Please upload a valid dental X-ray image for analysis.' });
      }
    } catch (err) {
      console.error('Image validation error:', err);
      deleteFileSafe(req.file.path);
      return res.status(400).json({ error: 'Invalid image format or corrupted file.' });
    }
  }

  // Call the Python ML Inference Pipeline (with 1 automatic retry on failure)
  const pythonBin = resolvePythonBin();
  const mlScriptPath = getMlScriptPath();
  const mlTimeoutMs = getMlTimeoutMs();

  let requestSettled = false;

  const finalizeAnalysis = async (aiResult) => {
    if (requestSettled) return;
    requestSettled = true;

    const isCorrect = aiResult.isCorrect !== undefined ? aiResult.isCorrect : 0;
    const rawBadgeText = aiResult.badgeText || 'Analysis Failed';
    const riskLevel = aiResult.riskLevel || 'Pending';
    const badgeText = normalizeClinicalBadge(rawBadgeText, riskLevel);
    const apiConfidence = normalizeClinicalConfidence(aiResult.confidence, riskLevel, badgeText);
    const dbConfidence = typeof aiResult.confidence === 'number' && !Number.isNaN(aiResult.confidence)
      ? aiResult.confidence
      : 0;
    const findings = filterClinicalDiagnoses(Array.isArray(aiResult.diagnoses) ? aiResult.diagnoses : []);
    const expSegRaw = parseJsonObjectSafe(aiResult.experimentalSegmentation);
    const overlayRelPath = aiResult.overlayFilename
      ? `/uploads/${path.basename(aiResult.overlayFilename)}`
      : (expSegRaw && expSegRaw.overlayFilename ? `/uploads/${path.basename(expSegRaw.overlayFilename)}` : null);
    const resolvedOverlayUrl = overlayRelPath ? resolveImageData(overlayRelPath) : null;
    const maxProbability = typeof aiResult.maxProbability === 'number'
      ? aiResult.maxProbability
      : (expSegRaw && typeof expSegRaw.maxProbability === 'number' ? expSegRaw.maxProbability : null);
    const measuredQuality =
      (expSegRaw && expSegRaw.imageQuality) ||
      (await recoverImageQualityFromPath(req.file.path));
    const expSegForStorage = expSegRaw
      ? {
        ...expSegRaw,
        overlayFilename: expSegRaw.overlayFilename || (overlayRelPath ? path.basename(overlayRelPath) : undefined),
        maxProbability,
        ...(measuredQuality && !expSegRaw.imageQuality ? { imageQuality: measuredQuality } : {})
      }
      : null;

    let finalToothInfo = req.body.toothInfo;
    if (!finalToothInfo || finalToothInfo === 'Auto-identified from X-ray') {
      finalToothInfo = aiResult.toothInfo || 'Pending Identification';
    }
    finalToothInfo = formatToothLabel(finalToothInfo);

    const diagnosesStr = JSON.stringify(findings);
    const expSegStr = expSegForStorage ? JSON.stringify(expSegForStorage) : null;

    db.run(
      `INSERT INTO analyses (userId, patientId, patientName, age, gender, previousTreatments, toothInfo, isCorrect, badgeText, confidence, riskLevel, imageUrl, overlayUrl, maxProbability, diagnoses, experimentalSegmentation)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        patientId,
        req.body.patientName || '',
        req.body.age || '',
        req.body.gender || '',
        req.body.previousTreatments || '',
        finalToothInfo,
        isCorrect,
        badgeText,
        dbConfidence,
        riskLevel,
        relativePath,
        overlayRelPath,
        maxProbability,
        diagnosesStr,
        expSegStr
      ],
      function (err) {
        if (err) {
          deleteFileSafe(req.file.path);
          return internalError(res, 'Analysis insert error:', err);
        }
        const recordId = this.lastID;

        const isFailed = badgeText === 'Analysis Failed';
        const isPendingOrSeg = !isFailed && (riskLevel === 'Pending' || apiConfidence === null);
        const alertType = isCorrect ? 'success' : (riskLevel === 'High' && !isPendingOrSeg && !isFailed ? 'warning' : 'info');
        const alertText = isFailed
          ? `AI analysis status for Patient #${patientId} (${finalToothInfo}): Analysis Failed.`
          : isPendingOrSeg
            ? (expSegForStorage
              ? `Experimental U-Net segmentation generated for Patient #${patientId} (${finalToothInfo}). Clinical diagnosis pending.`
              : `AI analysis status for Patient #${patientId} (${finalToothInfo}): ${badgeText}.`)
            : (isCorrect
              ? `AI Scan: Patient #${patientId} (${finalToothInfo}) validated successfully.`
              : `Procedural risk warning for Patient #${patientId} (${finalToothInfo}): ${badgeText}.`);

        db.run('INSERT INTO notifications (userId, text, type) VALUES (?, ?, ?)', [
          req.user.id,
          alertText,
          alertType
        ]);

        const hasOverlayFile = Boolean(overlayRelPath && resolveExistingFilePath(overlayRelPath));
        const responseImageUrl = resolveExistingFilePath(relativePath)
          ? buildAuthenticatedImagePath(recordId, 'original')
          : resolveImageData(relativePath);
        const responseOverlayUrl = hasOverlayFile
          ? buildAuthenticatedImagePath(recordId, 'overlay')
          : null;

        console.log('OVERLAY URL GENERATED:', responseOverlayUrl);

        res.json({
          id: recordId,
          patientId,
          maxProbability,
          imageQuality: measuredQuality || null,
          experimentalSegmentation: expSegForStorage || null,
          patientName: req.body.patientName || '',
          age: req.body.age || '',
          gender: req.body.gender || '',
          previousTreatments: req.body.previousTreatments || '',
          toothInfo: finalToothInfo,
          isCorrect,
          badgeText,
          confidence: apiConfidence,
          riskLevel,
          imageUrl: responseImageUrl,
          overlayUrl: responseOverlayUrl,
          diagnoses: findings,
          createdAt: new Date().toISOString()
        });
      }
    );
  };

  const buildFailureResult = (details) => ({
    isCorrect: 0,
    badgeText: 'Analysis Failed',
    riskLevel: 'Pending',
    confidence: 0,
    diagnoses: [{ finding: 'AI Pipeline Status', status: 'Analysis Failed', details }]
  });

  const runPythonAttempt = () => new Promise((resolveAttempt) => {
    let attemptSettled = false;
    let pythonData = '';
    let pythonStderr = '';
    let timeoutTimer = null;

    const finishAttempt = (outcome) => {
      if (attemptSettled) return;
      attemptSettled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      resolveAttempt(outcome);
    };

    let pythonProcess;
    try {
      pythonProcess = spawn(pythonBin, [mlScriptPath, req.file.path]);
    } catch (spawnErr) {
      console.error('Failed to spawn Python ML pipeline:', spawnErr);
      return finishAttempt({ ok: false, reason: `Failed to execute ML inference pipeline: ${spawnErr.message}` });
    }

    timeoutTimer = setTimeout(() => {
      console.error(`Python ML inference timed out after ${mlTimeoutMs}ms`);
      try {
        pythonProcess.kill('SIGKILL');
      } catch (_) {
        try {
          pythonProcess.kill();
        } catch (_) { }
      }
      finishAttempt({ ok: false, reason: `ML inference timed out after ${mlTimeoutMs}ms.` });
    }, mlTimeoutMs);

    pythonProcess.stdout.on('data', (data) => {
      pythonData += data.toString();
    });

    pythonProcess.stderr.on('data', (data) => {
      pythonStderr += data.toString();
    });

    pythonProcess.on('error', (spawnErr) => {
      console.error('Failed to spawn Python ML pipeline:', spawnErr);
      finishAttempt({ ok: false, reason: `Failed to execute ML inference pipeline: ${spawnErr.message}` });
    });

    pythonProcess.on('close', (code) => {
      if (attemptSettled) return;
      if (code !== 0) {
        console.error(`Python ML exited with code ${code}:`, pythonStderr || pythonData);
        return finishAttempt({ ok: false, reason: `ML inference process failed (exit code ${code}).` });
      }

      let aiResult;
      try {
        aiResult = JSON.parse(pythonData);
        console.log('PYTHON RESULT FROM NODE:', aiResult);
      } catch (e) {
        console.error('Failed to parse Python ML output:', pythonData);
        return finishAttempt({ ok: false, reason: 'Failed to parse ML inference output.' });
      }

      if (!aiResult || aiResult.error) {
        return finishAttempt({
          ok: false,
          reason: aiResult && aiResult.error ? String(aiResult.error) : 'ML inference did not return a valid prediction.'
        });
      }

      if (aiResult.badgeText === 'AI Integration Pending' || aiResult.riskLevel === 'Unknown') {
        aiResult = {
          ...aiResult,
          isCorrect: 0,
          badgeText: aiResult.badgeText || 'Clinical Diagnosis Pending',
          riskLevel: 'Pending',
          confidence: null
        };
      }

      finishAttempt({ ok: true, aiResult });
    });
  });

  (async () => {
    let outcome = await runPythonAttempt();
    if (!outcome.ok) {
      console.warn('Retrying ML inference once after failure:', outcome.reason);
      outcome = await runPythonAttempt();
    }
    if (outcome.ok) {
      finalizeAnalysis(outcome.aiResult);
    } else {
      finalizeAnalysis(buildFailureResult(outcome.reason));
    }
  })();
});

// Clear Search History (Mock)
router.post('/xray/clear-history', authenticateToken, (req, res) => {
  db.run('DELETE FROM analyses WHERE userId = ?', [req.user.id], function (err) {
    if (err) return internalError(res, 'Clear history error:', err);
    res.json({ message: 'History cleared successfully' });
  });
});

// Retrieve History List (lightweight metadata + authenticated image URLs by default; optional limit/offset pagination)
router.get('/xray/history', authenticateToken, (req, res) => {
  const rawLimit = Number(req.query.limit);
  const rawOffset = Number(req.query.offset);
  const hasLimit = Number.isInteger(rawLimit) && rawLimit > 0;
  const limit = hasLimit ? Math.min(rawLimit, 200) : null;
  const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  const includeImageData = req.query.includeImages === 'true';

  const sql = `SELECT a.*, COALESCE(NULLIF(p.name, ''), u.email) as doctorName, COALESCE(NULLIF(p.hospital, ''), 'Dental Care Center') as hospital
     FROM analyses a
     LEFT JOIN profiles p ON a.userId = p.userId
     LEFT JOIN users u ON a.userId = u.id
     WHERE a.userId = ?
     ORDER BY a.createdAt DESC${limit !== null ? ' LIMIT ? OFFSET ?' : ''}`;
  const params = limit !== null ? [req.user.id, limit, offset] : [req.user.id];

  db.all(
    sql,
    params,
    async (err, rows) => {
      if (err) return internalError(res, 'History query error:', err);
      await ensureImageQualityForRows(rows);
      const formatted = rows.map((row) => formatAnalysisRecordForApi(row, { includeImageData }));
      res.json(formatted);
    }
  );
});

// Stream Original X-Ray or Red Overlay Image On Demand (authenticated + user-scoped)
router.get('/xray/image/:id', authenticateMediaAccess, (req, res) => {
  const recordIdStr = String(req.params.id || '');
  if (!/^\d+$/.test(recordIdStr)) {
    return res.status(404).json({ error: 'Image record not found' });
  }
  const variant = String(req.query.variant || 'original').toLowerCase() === 'overlay' ? 'overlay' : 'original';
  db.get(
    `SELECT id, imageUrl, overlayUrl FROM analyses WHERE id = ? AND userId = ?`,
    [Number(recordIdStr), req.user.id],
    (err, row) => {
      if (err) return internalError(res, 'Image lookup error:', err);
      if (!row) return res.status(404).json({ error: 'Image record not found' });

      const relTarget = variant === 'overlay'
        ? deriveExistingOverlayRelPath(row.imageUrl, row.overlayUrl)
        : row.imageUrl;
      const absPath = resolveExistingFilePath(relTarget);
      if (!absPath) {
        return res.status(404).json({ error: 'Image file not found on server' });
      }

      const ext = path.extname(absPath).toLowerCase();
      const mimeType =
        ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/png';

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(path.resolve(absPath));
    }
  );
});

// Get Printable Report
router.get('/xray/report/:id', authenticateMediaAccess, (req, res) => {
  const reportIdStr = String(req.params.id || '');
  if (!/^\d+$/.test(reportIdStr)) {
    return res.status(404).json({ error: 'Report not found' });
  }
  db.get(
    `SELECT a.*, COALESCE(NULLIF(p.name, ''), u.email) as doctorName, COALESCE(NULLIF(p.hospital, ''), 'Dental Care Center') as hospital
     FROM analyses a 
     LEFT JOIN profiles p ON a.userId = p.userId 
     LEFT JOIN users u ON a.userId = u.id
     WHERE a.id = ? AND a.userId = ?`,
    [Number(reportIdStr), req.user.id],
    async (err, row) => {
      if (err) return internalError(res, 'Report lookup error:', err);
      if (!row) return res.status(404).json({ error: 'Report not found' });

      await ensureImageQualityForRows([row]);
      const formattedRow = formatAnalysisRecordForApi(row, { includeImageData: true });
      const findings = formattedRow.diagnoses;
      const expSeg = formattedRow.experimentalSegmentation;
      const imageQuality = formattedRow.imageQuality || (expSeg && expSeg.imageQuality) || null;
      const maxProbabilityPct = typeof formattedRow.maxProbability === 'number'
        ? `${Math.min(100, Math.max(0, formattedRow.maxProbability * 100)).toFixed(2)}%`
        : null;

      const riskUpper = String(formattedRow.riskLevel || 'Pending').toUpperCase();
      const badgeUpper = String(formattedRow.badgeText || '').toUpperCase();
      const isFailed = badgeUpper === 'ANALYSIS FAILED' || badgeUpper === 'AI ERROR' || riskUpper === 'ANALYSIS FAILED' || riskUpper === 'FAILED' || riskUpper === 'ERROR';
      const isPending = !isFailed && (riskUpper === 'PENDING' || riskUpper === 'UNKNOWN' || formattedRow.confidence === null || badgeUpper === 'PENDING' || badgeUpper === 'CLINICAL DIAGNOSIS PENDING' || badgeUpper === 'AI INTEGRATION PENDING');
      const isLowRisk = !isFailed && !isPending && (formattedRow.riskLevel === 'Low' || formattedRow.riskLevel === 'Normal' || formattedRow.badgeText === 'AI Validated' || formattedRow.badgeText === 'Normal' || formattedRow.badgeText === 'Optimal Obturation');
      const isHighRisk = !isFailed && !isPending && formattedRow.riskLevel === 'High';
      const isMediumRisk = !isFailed && !isPending && (formattedRow.riskLevel === 'Medium' || formattedRow.riskLevel === 'Moderate');

      const hasExperimentalSeg = Boolean(formattedRow.overlayUrl || maxProbabilityPct !== null || expSeg);
      const hasCompletedExperimentalSeg = !isFailed && Boolean(formattedRow.overlayUrl || (expSeg && expSeg.status === 'Experimental'));
      const hasIdentifiedTooth = Boolean(formattedRow.toothInfo && formattedRow.toothInfo !== 'Pending Identification');

      const analysisStatusText = isFailed ? 'Analysis Failed' : 'Analysis Complete';
      const statusBadgeLabel = isFailed
        ? 'Analysis Failed'
        : (hasCompletedExperimentalSeg && isPending)
          ? 'AI Analysis Complete (Experimental)'
          : isPending
            ? analysisStatusText
            : isHighRisk
              ? 'HIGH RISK'
              : isMediumRisk
                ? 'MODERATE'
                : 'NORMAL';
      const statusBadgeBg = (isFailed || isHighRisk)
        ? '#fee2e2'
        : (hasCompletedExperimentalSeg && isPending)
          ? '#eff6ff'
          : isPending
            ? '#dcfce7'
            : isMediumRisk
              ? '#fef3c7'
              : '#dcfce7';
      const statusBadgeColor = (isFailed || isHighRisk)
        ? '#b91c1c'
        : (hasCompletedExperimentalSeg && isPending)
          ? '#1e3a8a'
          : isPending
            ? '#15803d'
            : isMediumRisk
              ? '#b45309'
              : '#15803d';
      const statusBadgeBorder = (isFailed || isHighRisk)
        ? '1px solid #fecaca'
        : (hasCompletedExperimentalSeg && isPending)
          ? '1px solid #bfdbfe'
          : isPending
            ? '1px solid #bbf7d0'
            : isMediumRisk
              ? '1px solid #fcd34d'
              : '1px solid #bbf7d0';

      const maskPixelsVal = expSeg && typeof expSeg.maskPixels === 'number' ? expSeg.maskPixels : null;
      const regionCountVal = expSeg && typeof expSeg.regionCount === 'number' ? expSeg.regionCount : null;
      const largestRegionVal = expSeg && typeof expSeg.largestRegionPixels === 'number' ? expSeg.largestRegionPixels : null;
      const coverageVal = expSeg && typeof expSeg.maskCoveragePercent === 'number'
        ? `${expSeg.maskCoveragePercent.toFixed(2)}%`
        : null;
      const meanMaskProbPct = expSeg && typeof expSeg.meanMaskProbability === 'number'
        ? `${Math.min(100, Math.max(0, expSeg.meanMaskProbability * 100)).toFixed(2)}%`
        : null;
      const toothAxis = expSeg && expSeg.toothAxis ? expSeg.toothAxis : null;

      // 0. Overall Risk Assessment (ONLY for non-failed inference: two states only)
      let overallStatusText = 'No Risk Signal Detected by Current Model';
      let overallStatusBg = '#dcfce7';
      let overallStatusColor = '#15803d';
      let overallStatusBorder = '1px solid #bbf7d0';
      let overallDescText = 'No highlighted instrument-separation region detected by the current U-Net model.';
      let overallSuspectedFinding = 'No Separated Instrument Detected';
      let overallRecommendedAction = 'Manual clinical and radiographic review required for canal anatomy and non-instrument findings.';
      if (!isFailed) {
        if (!isPending) {
          if (isHighRisk || isMediumRisk) {
            const findingName = formattedRow.badgeText || 'Clinical Risk Flagged';
            overallStatusText = 'Potential Risk Detected';
            overallStatusBg = isHighRisk ? '#fee2e2' : '#fef3c7';
            overallStatusColor = isHighRisk ? '#b91c1c' : '#b45309';
            overallStatusBorder = isHighRisk ? '1px solid #fecaca' : '1px solid #fcd34d';
            overallDescText = `Suspected finding: ${findingName}.`;
            overallSuspectedFinding = findingName;
            overallRecommendedAction = 'Targeted clinical and radiographic evaluation recommended.';
          } else {
            overallStatusText = 'No Risk Signal Detected by Current Model';
            overallStatusBg = '#dcfce7';
            overallStatusColor = '#15803d';
            overallStatusBorder = '1px solid #bbf7d0';
            overallDescText = 'Current instrument-separation model recorded no risk signal.';
            overallSuspectedFinding = 'No Separated Instrument Detected';
            overallRecommendedAction = 'Routine manual radiographic review recommended for canal anatomy and non-instrument findings.';
          }
        } else if ((maskPixelsVal !== null && maskPixelsVal > 0) || (maskPixelsVal === null && formattedRow.overlayUrl)) {
          const regionSummary = maskPixelsVal !== null
            ? ` (mask: ${maskPixelsVal} px${regionCountVal !== null ? `, ${regionCountVal} region${regionCountVal === 1 ? '' : 's'}` : ''})`
            : '';
          overallStatusText = 'Potential Risk Detected';
          overallStatusBg = '#fef3c7';
          overallStatusColor = '#b45309';
          overallStatusBorder = '1px solid #fcd34d';
          overallDescText = 'Suspected finding: Potential Instrument Separation (region highlighted by U-Net).';
          overallSuspectedFinding = 'Potential Instrument Separation';
          overallRecommendedAction = `Targeted endodontic review of the highlighted region recommended${regionSummary}.`;
        } else {
          overallStatusText = 'No Risk Signal Detected by Current Model';
          overallStatusBg = '#dcfce7';
          overallStatusColor = '#15803d';
          overallStatusBorder = '1px solid #bbf7d0';
          overallDescText = 'No highlighted instrument-separation region detected by the current U-Net model.';
          overallSuspectedFinding = 'No Separated Instrument Detected';
          overallRecommendedAction = 'Manual clinical and radiographic review required for canal anatomy and non-instrument findings.';
        }
      }

      // 1. Tooth Alignment Risk
      let alignmentStatusText = 'Axis Extraction Unsuccessful';
      let alignmentStatusColor = '#475569';
      let alignmentDescText = 'OpenCV PCA orientation was not recorded for this historical scan.';
      if (isFailed) {
        alignmentStatusText = 'Axis Extraction Unsuccessful';
        alignmentStatusColor = '#b91c1c';
        alignmentDescText = 'Analysis failed before PCA orientation could be measured.';
      } else if (toothAxis && toothAxis.status === 'Experimental Axis Measured' && typeof toothAxis.measuredAngleDeg === 'number') {
        alignmentStatusText = `Experimental Orientation: ${toothAxis.measuredAngleDeg.toFixed(2)}°`;
        alignmentStatusColor = '#1e3a8a';
        alignmentDescText = 'Principal axis angle relative to image vertical (uncalibrated).';
      } else if (toothAxis && toothAxis.status === 'Axis Extraction Unsuccessful') {
        alignmentStatusText = 'Axis Extraction Unsuccessful';
        alignmentStatusColor = '#475569';
        alignmentDescText = toothAxis.reason || 'Reliable single-tooth contour could not be isolated.';
      }

      // 2. Clinical Diagnosis
      let clinicalDiagnosisText = 'Pending Validation';
      let clinicalDiagDescText = 'Segmentation counts were not recorded on this historical scan.';
      if (isFailed) {
        clinicalDiagnosisText = 'Analysis Failed';
        clinicalDiagDescText = 'Inference could not be completed.';
      } else if (!isPending) {
        clinicalDiagnosisText = `${formattedRow.badgeText}${formattedRow.confidence != null ? ` (${formattedRow.confidence}% Confidence)` : ''}`;
        clinicalDiagDescText = 'Recorded assessment from validated model output.';
      } else if (maskPixelsVal !== null && maskPixelsVal > 0) {
        clinicalDiagnosisText = 'Highlighted Region Detected';
        const parts = ['Experimental Potential Instrument Separation'];
        if (regionCountVal !== null) parts.push(`Regions: ${regionCountVal}`);
        if (largestRegionVal !== null) parts.push(`Largest: ${largestRegionVal} px`);
        if (maxProbabilityPct) parts.push(`Max prob: ${maxProbabilityPct}`);
        if (meanMaskProbPct) parts.push(`Mean: ${meanMaskProbPct}`);
        clinicalDiagDescText = `${parts.join(' • ')}.`;
      } else if (maskPixelsVal === 0) {
        clinicalDiagnosisText = 'No Highlighted Region Detected';
        clinicalDiagDescText = `Experimental scan summary • Regions: 0 • Largest: 0 px • Max prob: ${maxProbabilityPct || 'Not Available'} • Mean: N/A.`;
      }

      // 3. Procedural Risk Status
      let proceduralRiskText = 'Manual Radiographic Review Required';
      let proceduralStatusColor = '#475569';
      let proceduralDescText = 'Segmentation coverage was not recorded on this historical scan.';
      if (isFailed) {
        proceduralRiskText = 'Unavailable';
        proceduralStatusColor = '#b91c1c';
        proceduralDescText = 'Could not evaluate procedural status due to inference error.';
      } else if (!isPending) {
        proceduralRiskText = isHighRisk ? 'High Risk' : (isMediumRisk ? 'Moderate Risk' : 'Normal / Low Risk');
        proceduralStatusColor = statusBadgeColor;
        proceduralDescText = 'Recorded procedural risk classification.';
      } else if (maskPixelsVal !== null && maskPixelsVal > 0) {
        proceduralRiskText = 'Highlighted Region Requires Review';
        proceduralStatusColor = '#1e3a8a';
        const pParts = [`Mask: ${maskPixelsVal} px`];
        if (coverageVal) pParts.push(`Coverage: ${coverageVal}`);
        if (largestRegionVal !== null) pParts.push(`Largest: ${largestRegionVal} px`);
        proceduralDescText = `${pParts.join(' • ')}.`;
      } else if (maskPixelsVal === 0) {
        proceduralRiskText = 'Manual Radiographic Review Required';
        proceduralStatusColor = '#475569';
        proceduralDescText = `Mask: 0 px • Coverage: ${coverageVal || '0.00%'} • Largest: 0 px.`;
      }

      const aiPipelineStatusText = isFailed
        ? 'Analysis Failed'
        : hasCompletedExperimentalSeg
          ? 'AI Analysis Complete (Experimental)'
          : analysisStatusText;
      const demographicsQualityText = imageQuality
        ? `${imageQuality.rating} (${imageQuality.resolution})`
        : 'Unavailable (Source Missing)';
      const segModelText = (expSeg && expSeg.model) || (hasExperimentalSeg ? 'UNet (Experimental)' : 'Not Available');
      const segTargetText = (expSeg && expSeg.target) || 'Not Available';
      const maskPixelCountText = (expSeg && typeof expSeg.maskPixels === 'number')
        ? `${expSeg.maskPixels} pixels`
        : 'Not Available';
      const modelInputResolutionText = (expSeg && typeof expSeg.inputSize === 'number')
        ? `${expSeg.inputSize} × ${expSeg.inputSize}`
        : 'Not Available';
      const qualityMetricsRowsHtml = imageQuality
        ? `
        <span style="font-weight: 700; color: #0f172a;">Image Quality Rating:</span>
        <span>${escapeHtml(imageQuality.rating)} (${escapeHtml(imageQuality.exposureStatus)})</span>

        <span style="font-weight: 700; color: #0f172a;">Original Resolution:</span>
        <span>${escapeHtml(imageQuality.resolution)}</span>

        <span style="font-weight: 700; color: #0f172a;">Sharpness / Brightness / Contrast:</span>
        <span>Laplacian ${Number(imageQuality.laplacianVariance).toFixed(1)} • Mean ${Number(imageQuality.brightnessMean).toFixed(1)} • Std ${Number(imageQuality.contrastStd).toFixed(1)}</span>

        <span style="font-weight: 700; color: #0f172a;">Exposure Clipping:</span>
        <span>Dark (&lt;15): ${Number(imageQuality.underexposedPercent).toFixed(1)}% • Bright (&gt;240): ${Number(imageQuality.overexposedPercent).toFixed(1)}%</span>`
        : '';

      const experimentalSectionHtml = hasExperimentalSeg
        ? `
    <!-- EXPERIMENTAL AI SEGMENTATION -->
    <div style="margin-bottom: 20px; padding: 12px 14px; background: #f8fafc; border: 1px dashed #94a3b8; border-radius: 8px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
        <span style="font-weight: 700; font-size: 12px; color: #0f172a;">EXPERIMENTAL AI SEGMENTATION</span>
        <span style="font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #e2e8f0; color: #334155;">Research Output Only</span>
      </div>
      <div style="display: grid; grid-template-columns: 240px 1fr; gap: 6px 12px; font-size: 11.5px; color: #334155; line-height: 1.5;">
        <span style="font-weight: 700; color: #0f172a;">AI Pipeline Status:</span>
        <span>${escapeHtml(aiPipelineStatusText)}</span>

        <span style="font-weight: 700; color: #0f172a;">Segmentation Model:</span>
        <span>${escapeHtml(segModelText)}</span>

        <span style="font-weight: 700; color: #0f172a;">Segmentation Target:</span>
        <span>${escapeHtml(segTargetText)}</span>

        <span style="font-weight: 700; color: #0f172a;">Maximum Pixel Prediction Probability:</span>
        <span style="font-weight: 700; color: #0f172a;">${escapeHtml(maxProbabilityPct || 'Not Available')}</span>

        <span style="font-weight: 700; color: #0f172a;">Segmented Mask Pixel Count:</span>
        <span>${escapeHtml(maskPixelCountText)}</span>

        <span style="font-weight: 700; color: #0f172a;">Model Input Resolution:</span>
        <span>${escapeHtml(modelInputResolutionText)}</span>
        ${qualityMetricsRowsHtml}
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 11.5px;">
        <span style="font-weight: 700; color: #0f172a;">Overall Risk Status:</span>
        <span style="font-weight: 700; font-size: 10.5px; padding: 2px 8px; border-radius: 999px; background: ${isFailed ? '#fee2e2' : overallStatusBg}; color: ${isFailed ? '#b91c1c' : overallStatusColor}; border: ${isFailed ? '1px solid #fecaca' : overallStatusBorder};">
          ${escapeHtml(isFailed ? 'Analysis Failed' : overallStatusText)}
        </span>
      </div>
      <div style="margin-top: 8px; padding: 8px 10px; border-radius: 6px; background: #ffffff; border: 1px solid #cbd5e1; border-left: 3px solid ${isFailed ? '#b91c1c' : overallStatusColor}; font-size: 11px; line-height: 1.45;">
        <div style="font-weight: 700; color: #475569; margin-bottom: 2px;">Identified Finding</div>
        ${isFailed ? `
          <div style="color: #b91c1c; font-weight: 600;">Unavailable — Automated inference failed. Please re-run analysis or review manually.</div>
        ` : `
          <div style="font-weight: 700; color: ${overallStatusColor}; margin-bottom: 2px;">${escapeHtml(overallSuspectedFinding)}</div>
          <div style="color: #475569;">${escapeHtml(overallRecommendedAction)}</div>
        `}
      </div>
    </div>`
        : '';

      const clinicalFindingsSectionHtml = findings.length > 0
        ? `
    <!-- DETAILED ENDODONTIC FINDINGS -->
    <div class="findings-container">
      <div class="section-head">DETAILED ENDODONTIC FINDINGS</div>
      <table class="findings-table">
        <thead>
          <tr>
            <th style="width: 30%">Diagnostic Parameter</th>
            <th style="width: 20%">Status</th>
            <th style="width: 50%">Clinical Observation &amp; Recommendation</th>
          </tr>
        </thead>
        <tbody>
          ${findings.map(d => `
            <tr>
              <td style="font-weight: 600; color: #334155">${escapeHtml(d.finding)}</td>
              <td>
                <span style="font-weight: 700; color: ${d.status === 'Optimal' || d.status === 'None' ? '#059669' : (d.status === 'Analysis Failed' || formattedRow.riskLevel === 'High' ? '#dc2626' : '#d97706')}">
                  ${escapeHtml(d.status)}
                </span>
              </td>
              <td style="color: #475569; line-height: 1.4">${escapeHtml(d.details)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>`
        : '';

      const reportNonce = crypto.randomBytes(16).toString('base64');

      // HTML Printable Template
      const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>EndoVision AI Diagnostic Report - Patient #${escapeHtml(row.patientId)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      color: #1e293b;
      margin: 0;
      padding: 0;
      background-color: #f1f5f9;
      display: flex;
      justify-content: center;
    }
    .report-container {
      width: 210mm;
      min-height: 297mm;
      max-width: 800px;
      margin: 0 auto;
      padding: 14mm 16mm;
      background: #ffffff;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
    }
    .print-btn-container {
      position: absolute;
      top: 20px;
      right: 20px;
    }
    @media print {
      body { background-color: #fff; }
      .report-container { padding: 0; box-shadow: none; border: none; min-height: auto; }
      .no-print { display: none !important; }
    }
    
    /* 1. HEADER */
    .header {
      display: flex;
      justify-content: space-between;
      border-bottom: 2px solid #1e3a8a;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .hospital-name {
      font-size: 20px;
      font-weight: 800;
      margin: 0;
      color: #0f172a;
      text-transform: uppercase;
    }
    .dept-name {
      font-size: 12px;
      color: #475569;
      margin: 4px 0 0 0;
      font-weight: 500;
    }
    .doc-name {
      font-size: 12px;
      color: #475569;
      margin: 2px 0 0 0;
      font-weight: 500;
    }
    .report-title {
      font-size: 14px;
      color: #1e3a8a;
      font-weight: 800;
      text-transform: uppercase;
      margin-bottom: 4px;
      text-align: right;
    }
    .report-meta {
      font-size: 12px;
      color: #475569;
      text-align: right;
    }

    /* 2. DEMOGRAPHICS */
    .demographics {
      padding: 10px 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      margin-bottom: 24px;
    }
    .demo-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      font-size: 11px;
    }
    .demo-label {
      color: #64748b;
      font-weight: 600;
      display: block;
      margin-bottom: 2px;
    }
    .demo-value {
      font-weight: 700;
      font-size: 12px;
    }

    /* 3. IMAGING & AI RISK */
    .imaging-risk {
      display: grid;
      grid-template-columns: 45% 55%;
      gap: 20px;
      margin-bottom: 24px;
    }
    .section-head {
      font-weight: 700;
      font-size: 12px;
      color: #0f172a;
      margin-bottom: 8px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
    }
    .xray-wrapper {
      display: inline-block;
      width: fit-content;
      max-width: 100%;
      background: transparent;
      padding: 0;
      margin: 0 auto;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
    }
    .xray-img {
      width: auto;
      max-width: 100%;
      height: auto;
      max-height: 220px;
      object-fit: contain;
      display: block;
      border-radius: 6px;
      margin: 0 auto;
    }
    .xray-caption {
      font-size: 11px;
      color: #64748b;
      margin-top: 6px;
      font-style: italic;
      text-align: center;
    }
    .risk-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f1f5f9;
      padding: 10px 12px;
      border-radius: 6px;
      margin-bottom: 12px;
    }
    .summary-text {
      font-size: 12px;
      color: #334155;
      line-height: 1.5;
    }

    /* 4. STRUCTURAL & GEOMETRY */
    .tables-container {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 24px;
    }
    .info-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .info-table td {
      padding: 6px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .info-table td:first-child {
      color: #64748b;
      font-weight: 600;
      width: 45%;
    }
    .info-table td:last-child {
      color: #0f172a;
      font-weight: 500;
    }

    /* 5. DIAGNOSTIC FINDINGS */
    .findings-container {
      margin-bottom: 32px;
    }
    .findings-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .findings-table th {
      text-align: left;
      padding: 8px;
      background: #f8fafc;
      border-bottom: 2px solid #cbd5e1;
      color: #475569;
      font-weight: 700;
    }
    .findings-table td {
      padding: 8px;
      border-bottom: 1px solid #e2e8f0;
    }

    /* 6. FOOTER */
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: auto;
      border-top: 1px solid #e2e8f0;
      padding-top: 16px;
    }
    .footer-note {
      font-size: 10px;
      color: #64748b;
      font-style: italic;
      max-width: 60%;
    }
    .footer-sig {
      font-size: 11px;
      color: #0f172a;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="print-btn-container no-print">
    <button id="print-report-btn" style="background-color: #2D6A4F; color: white; border: none; padding: 10px 20px; font-size: 14px; border-radius: 4px; cursor: pointer; font-weight: bold;">
      Print / Save as PDF
    </button>
  </div>
  <div class="report-container">
    <!-- 1. HOSPITAL LETTERHEAD & REPORT HEADER -->
    <div class="header">
      <div>
        <h1 class="hospital-name">${escapeHtml(row.hospital || 'City Dental Hospital')}</h1>
        <p class="dept-name">Department of Endodontics & Radiodiagnosis</p>
        <p class="doc-name">Reporting Clinician: ${escapeHtml(row.doctorName || 'Dr. Julian Reed')}</p>
      </div>
      <div>
        <div class="report-title">EndoVision AI — Diagnostic Report</div>
        <div class="report-meta">Report ID: <strong>#RPT-${escapeHtml(row.id)}</strong></div>
        <div class="report-meta">Date: <strong>${escapeHtml(new Date(row.createdAt).toLocaleString())}</strong></div>
      </div>
    </div>

    <!-- 2. SECTION I: PATIENT & CLINICAL DEMOGRAPHICS -->
    <div class="demographics" style="margin-bottom: 20px;">
      <div class="demo-grid">
        <div><span class="demo-label">Patient Name</span><span class="demo-value">${escapeHtml(row.patientName || 'Registered Patient')}</span></div>
        <div><span class="demo-label">Patient ID</span><span class="demo-value">#${escapeHtml(row.patientId)}</span></div>
        <div><span class="demo-label">Age / Gender</span><span class="demo-value">${escapeHtml(row.age || 'N/A')} / ${escapeHtml(row.gender || 'N/A')}</span></div>
        ${hasIdentifiedTooth ? `<div><span class="demo-label">Target Tooth</span><span class="demo-value">${escapeHtml(formattedRow.toothInfo)}</span></div>` : ''}
        <div><span class="demo-label">Previous Treatment</span><span class="demo-value">${escapeHtml(formattedRow.previousTreatments || 'None Reported')}</span></div>
        <div><span class="demo-label">Image Modality</span><span class="demo-value">Digital Periapical Radiograph (RVG)</span></div>
        <div><span class="demo-label">Image Quality</span><span class="demo-value">${escapeHtml(demographicsQualityText)}</span></div>
        <div${hasIdentifiedTooth ? '' : ' style="grid-column: span 2;"'}>
          <span class="demo-label">Evaluation Status</span>
          <span style="font-weight: 700; font-size: 11px; padding: 2px 8px; border-radius: 4px; display: inline-block; background: ${statusBadgeBg}; color: ${statusBadgeColor}; border: ${statusBadgeBorder}">
            ${escapeHtml(statusBadgeLabel)}
          </span>
        </div>
      </div>
    </div>

    <!-- 3. SECTION II: SIDE-BY-SIDE RADIOGRAPHIC IMAGING (ORIGINAL + RED OVERLAY) -->
    <div style="margin-bottom: 20px;">
      <div class="section-head">RADIOGRAPHIC SCAN &amp; SEGMENTATION VIEW</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: stretch;">
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: space-between; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px;">
          <div style="flex: 1; width: 100%; display: flex; align-items: center; justify-content: center; min-height: 220px;">
            <img
              src="${escapeHtml(formattedRow.imageUrl)}"
              alt="Original Dental X-Ray"
              class="xray-img"
            />
          </div>
          <div class="xray-caption" style="font-style: normal; font-weight: 600; color: #475569; margin-top: 8px;">
            Original Dental X-Ray
          </div>
        </div>
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: space-between; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px;">
          <div style="flex: 1; width: 100%; display: flex; align-items: center; justify-content: center; min-height: 220px;">
            ${formattedRow.overlayUrl ? `
              <img
                src="${escapeHtml(formattedRow.overlayUrl)}"
                alt="Red Segmentation Highlight Overlay"
                class="xray-img"
              />
            ` : `
              <div style="font-size: 11px; color: #64748b; text-align: center; padding: 24px 12px; font-style: italic;">
                Red segmentation overlay was not generated for this scan.
              </div>
            `}
          </div>
          <div class="xray-caption" style="font-style: normal; font-weight: 600; color: #475569; margin-top: 8px;">
            Red Segmentation Highlight Overlay (Experimental)
          </div>
        </div>
      </div>
    </div>

    <!-- 4. SECTION III: CLINICAL RISK ASSESSMENT -->
    <div style="margin-bottom: 20px;">
      <div class="section-head">CLINICAL RISK ASSESSMENT</div>
      ${isFailed ? `
      <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 12px 14px; font-size: 11.5px; color: #991b1b; line-height: 1.5;">
        <strong>Inference Failed:</strong> Automated ML inference could not be completed after automatic retry. No overall risk assessment was generated for this scan. Please re-run analysis from the X-Ray Auditor.
      </div>
      ` : `
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px;">
          <div style="font-weight: 700; font-size: 11px; color: #0f172a; margin-bottom: 4px;">Overall Risk Assessment</div>
          <div style="font-weight: 700; font-size: 11px; color: ${overallStatusColor}; margin-bottom: 5px;">${escapeHtml(overallStatusText)}</div>
          <div style="font-size: 10.5px; color: #475569; line-height: 1.45;">${escapeHtml(overallDescText)}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px;">
          <div style="font-weight: 700; font-size: 11px; color: #0f172a; margin-bottom: 4px;">Tooth Alignment Risk</div>
          <div style="font-weight: 700; font-size: 11px; color: ${alignmentStatusColor}; margin-bottom: 5px;">${escapeHtml(alignmentStatusText)}</div>
          <div style="font-size: 10.5px; color: #475569; line-height: 1.45;">${escapeHtml(alignmentDescText)}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px;">
          <div style="font-weight: 700; font-size: 11px; color: #0f172a; margin-bottom: 4px;">Clinical Diagnosis</div>
          <div style="font-weight: 700; font-size: 11px; color: ${!isPending ? statusBadgeColor : '#1e3a8a'}; margin-bottom: 5px;">${escapeHtml(clinicalDiagnosisText)}</div>
          <div style="font-size: 10.5px; color: #475569; line-height: 1.45;">${escapeHtml(clinicalDiagDescText)}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px;">
          <div style="font-weight: 700; font-size: 11px; color: #0f172a; margin-bottom: 4px;">Procedural Risk Status</div>
          <div style="font-weight: 700; font-size: 11px; color: ${proceduralStatusColor}; margin-bottom: 5px;">${escapeHtml(proceduralRiskText)}</div>
          <div style="font-size: 10.5px; color: #475569; line-height: 1.45;">${escapeHtml(proceduralDescText)}</div>
        </div>
      </div>
      `}
    </div>

    ${experimentalSectionHtml}

    ${clinicalFindingsSectionHtml}

    <!-- 6. HOSPITAL SIGN-OFF & FOOTER -->
    <div class="footer">
      <div class="footer-note" style="font-style: normal; font-size: 10.5px;">
        AI-assisted experimental findings — clinical verification required.
      </div>
      <div class="footer-sig">
        Attending Clinician Signature: ______________________ (${escapeHtml(row.doctorName || 'Dr. Julian Reed')})
      </div>
    </div>
  </div>
  <script nonce="${reportNonce}">
    (function () {
      var btn = document.getElementById('print-report-btn');
      if (btn) btn.addEventListener('click', function () { window.print(); });
    })();
  </script>
</body>
</html>
      `;
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'nonce-${reportNonce}'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(html);
    }
  );
});

// Safe Python Environment Health Check (redacts internal filesystem paths for unauthenticated callers)
router.get('/health/python', async (req, res) => {
  const health = await checkPythonHealth();
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  let isAuthed = false;
  if (token) {
    try {
      jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
      isAuthed = true;
    } catch (_) { }
  }

  if (isAuthed) {
    return res.status(health.ok ? 200 : 503).json(health);
  }
  const publicPayload = {
    ok: health.ok,
    status: health.status,
    ...(health.version ? { version: health.version } : {}),
    ...(health.ok ? {} : { error: 'Python ML runtime unavailable.' })
  };
  return res.status(health.ok ? 200 : 503).json(publicPayload);
});

// Sanitized Router Error Middleware (handles Multer size/type errors even when router is mounted standalone)
router.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size limit (15 MB).' });
  }
  if (err && err.message && err.message.startsWith('Unsupported file type')) {
    return res.status(400).json({ error: err.message });
  }
  return internalError(res, 'Router middleware error:', err);
});

router.checkPythonHealth = checkPythonHealth;
router.resolvePythonBin = resolvePythonBin;
router.getMlTimeoutMs = getMlTimeoutMs;

module.exports = router;
