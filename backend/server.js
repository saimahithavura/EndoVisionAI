require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  console.error('FATAL: JWT_SECRET environment variable must be configured.');
  process.exit(1);
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');

const routes = require('./routes');
require('./db'); // Trigger db setup

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
app.use(
  helmet({
    // Cross-origin Web UI (:5173) loads authenticated radiograph/avatar <img> assets from :5000
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Report route applies strict per-response nonce CSP; JSON endpoints do not serve active HTML
    contentSecurityPolicy: false
  })
);

const defaultOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4174',
  'http://127.0.0.1:4174',
  'capacitor://localhost',
  'http://localhost'
];
const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = new Set(
  process.env.NODE_ENV === 'production' && configuredOrigins.length > 0
    ? configuredOrigins
    : [...defaultOrigins, ...configuredOrigins]
);

const corsMiddleware = cors({
  origin(origin, callback) {
    // Allow requests without Origin header (Android native app, CLI/curl, server-to-server)
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204
});

// Handle OPTIONS preflight before body parsing, auth middleware, and API routes
app.options('*', corsMiddleware);
app.use(corsMiddleware);

// Parse requests with bounded payload sizes
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Ensure upload directory exists (never expose /uploads statically without auth)
const uploadDir = process.env.ENDOVISION_UPLOADS_DIR
  ? path.resolve(process.env.ENDOVISION_UPLOADS_DIR)
  : path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Mount REST routes
app.use('/api', routes);

// Base route
app.get('/', (req, res) => {
  res.json({ message: 'EndoVision AI Shared Backend is online.' });
});

// Sanitized Multer / Express error handler (avoid stack traces in HTTP responses)
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size limit (15 MB).' });
  }
  if (err && err.message && err.message.startsWith('Unsupported file type')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('Unhandled server error:', err && err.message ? err.message : err);
  return res.status(500).json({ error: 'An internal server error occurred.' });
});

// Run server
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`EndoVision AI Server running on http://0.0.0.0:${PORT}`);
    console.log(`====================================================`);
    if (typeof routes.checkPythonHealth === 'function') {
      routes.checkPythonHealth().then((health) => {
        if (health.ok) {
          console.log(`Python ML runtime healthy: ${health.pythonBin} (v${health.version})`);
        } else {
          console.warn(`Python ML runtime check failed: ${health.error}`);
        }
      }).catch((err) => {
        console.warn('Python ML runtime check error:', err.message);
      });
    }
  });
}

module.exports = app;
