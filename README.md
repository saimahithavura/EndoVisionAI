# EndoVision AI — Endodontic Radiograph Analysis & Quality Assurance Platform

[![EndoVision AI — Full 4-Suite CI & Excel Reports](https://github.com/saimahithavura/EndoVisionAI/actions/workflows/all-tests.yml/badge.svg)](https://github.com/saimahithavura/EndoVisionAI/actions/workflows/all-tests.yml)
![Platform](https://img.shields.io/badge/Platform-Web%20%2B%20Android-1D3557)
![Frontend](https://img.shields.io/badge/Web-React%2018%20%7C%20TypeScript%20%7C%20Vite-61DAFB?logo=react&logoColor=000)
![Android](https://img.shields.io/badge/Android-Kotlin%20%7C%20Jetpack%20Compose-3DDC84?logo=android&logoColor=000)
![Backend](https://img.shields.io/badge/Backend-Node.js%2020%20%7C%20Express%20%7C%20SQLite-339933?logo=nodedotjs&logoColor=fff)
![ML](https://img.shields.io/badge/ML-PyTorch%20CPU%20U--Net%20%7C%20OpenCV-EE4C2C?logo=pytorch&logoColor=fff)
![Security](https://img.shields.io/badge/Security%20Score-93%2F100%20(SAST%20%2B%20DAST)-2A9D8F)

**EndoVision AI** is a final-year capstone full-stack dental informatics application providing AI-assisted periapical radiograph evaluation across both a **React + TypeScript Web portal** and a **native Kotlin + Jetpack Compose Android application**, powered by a shared **Node.js / Express + SQLite REST backend** and a **Python PyTorch U-Net + OpenCV** computer-vision sidecar.

> **Research & Clinical Notice:** The integrated AI pipeline performs **experimental separated-instrument segmentation**, **uncalibrated OpenCV PCA tooth-axis measurement**, and **objective radiographic image quality assessment**. It is **not clinically validated** and must not be used as an autonomous clinical diagnosis tool.

---

## Table of Contents

- [1. Project Overview & Objectives](#1-project-overview--objectives)
- [2. Key Features](#2-key-features)
- [3. Technology Stack](#3-technology-stack)
- [4. System Architecture](#4-system-architecture)
- [5. Folder Structure](#5-folder-structure)
- [6. Installation & Local Setup (Windows, Web & Android)](#6-installation--local-setup-windows-web--android)
- [7. U-Net Model & OpenCV Computer Vision Pipeline](#7-u-net-model--opencv-computer-vision-pipeline)
- [8. Backend REST API Overview](#8-backend-rest-api-overview)
- [9. Automated Testing & QA Suites](#9-automated-testing--qa-suites)
- [10. GitHub Actions CI & Excel Report Artifacts](#10-github-actions-ci--excel-report-artifacts)
- [11. Clinical Limitations & Security Precautions](#11-clinical-limitations--security-precautions)

---

## 1. Project Overview & Objectives

Endodontic procedural complications—such as separated endodontic instruments inside root canals—require careful radiographic inspection. EndoVision AI unifies clinical scan management, radiograph visualization, and experimental segmentation highlights across desktop browsers and mobile devices using a single shared backend.

### Capstone Objectives

1. **Cross-Platform Parity:** Deliver consistent workflows, layouts, themes (`Light`, `Dark`, and `System Default`), and data synchronization across Web and Android clients.
2. **Real Image-Dependent Inference:** Replace static or simulated outputs with live Python execution of a trained PyTorch U-Net checkpoint (`instrument_unet.pth`), paired with OpenCV-based PCA orientation analysis and Laplacian image quality evaluation.
3. **Clinical Integrity & Transparency:** Separate experimental pixel-level probabilities (`maxProbability`) from diagnostic confidence and clearly report missing or unvalidated clinical measurements.
4. **Application Security Hardening:** Protect clinician authentication, patient radiographs, and HTML/PDF reports with strict JWT verification, rate limiting, Helmet/CSP headers, restricted CORS, and HTML escaping.
5. **Reproducible Multi-Suite Verification:** Automate functional E2E testing (Selenium & Appium), security auditing (SAST, DAST, SCA, secret scanning), and baseline load testing (100 concurrent virtual users) with structured Excel (`.xlsx`) reporting.

---

## 2. Key Features

- **Authentication & Account Security:** Registration, login, per-account `tokenVersion` logout revocation, clinician profile/avatar management, and 6-digit email OTP password reset (`Nodemailer`).
- **X-Ray Upload & Analysis:** Multipart radiograph upload (`JPG`, `PNG`, `JPEG`, bounded to `15 MB` with magic-byte validation), automatic single retry on inference failure, original radiograph + red segmentation overlay (`*_overlay.png`) visualization, and `Risk Cases` / `Standard / Routine` / `Patients Scanned` dynamic dashboard metrics.
- **Four Radiographic Assessment Cards:**
  - **Overall Risk Assessment** (`Potential Risk Detected` vs. `No Risk Signal Detected by Current Model`)
  - **Tooth Alignment Risk** (uncalibrated OpenCV PCA axis measurement or explicit rejection reason)
  - **Clinical Diagnosis** (experimental region count, area, max/mean pixel probability)
  - **Procedural Risk Status** (pixel count, coverage percentage, and review guidance)
- **Image Quality & Radiographic Metrics:** Resolution (`W × H`), Laplacian sharpness variance, brightness mean, contrast standard deviation, dynamic range (`p95 - p5`), and exposure classification (`Good` / `Moderate` / `Poor`).
- **Clinical Records & Analytics:** Search by patient name, patient ID, or finding; notification inbox with read-state persistence; historical record compatibility; and clinical analytics summaries.
- **Printable & Shareable Diagnostic Reports:** Side-by-side original and overlay X-rays, metadata tables, CSP-nonce-protected HTML print view, client-side PDF download (`jsPDF` + `html2canvas` on Web; native `PdfDocument` generation on Android), and PDF file sharing.

---

## 3. Technology Stack

| Layer | Technologies Used |
| --- | --- |
| **Web Frontend** | React `18.3.1`, TypeScript `5.2.2`, Vite `5.3.1`, `lucide-react`, `jsPDF`, `html2canvas` |
| **Android App** | Kotlin `2.2.10`, Jetpack Compose BOM `2024.09.00`, Material 3, Navigation Compose `2.7.7`, Coil `2.6.0`, AGP `9.1.1`, `compileSdk 35` / `minSdk 24` |
| **Shared Backend** | Node.js `20`, Express `4.19.2`, SQLite (`sqlite3 ^6.0.1`), `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, `multer`, `jimp`, `nodemailer` |
| **ML & Vision Sidecar** | Python `3.11`, PyTorch `2.15.0` (CPU wheels in CI), Torchvision (`0.29.2` local / `0.29.1+cpu` CI), OpenCV (`opencv-python 4.9.0.80` local / `opencv-python-headless 4.9.0.80` CI), NumPy `1.26.4` |
| **QA & Security Automation** | `selenium-webdriver ^4.27.0`, `appium ^2.15.0`, `appium-uiautomator2-driver ^3.9.4`, `webdriverio ^9.7.0`, `exceljs ^4.4.0`, custom SAST/DAST/load scripts, Semgrep, Trivy, Gitleaks, `npm audit`, `pip-audit` |
| **CI/CD** | GitHub Actions (`ubuntu-latest`), `reactivecircus/android-emulator-runner@v2`, `browser-actions/setup-chrome@v1` |

---

## 4. System Architecture

```mermaid
flowchart TD
    WebClient["Web Client (React 18 + TypeScript + Vite :3000)"] -->|HTTPS / REST + Bearer JWT| API["Shared Express API (:5000)"]
    AndroidClient["Android App (Kotlin + Jetpack Compose)"] -->|REST + Bearer JWT| API

    subgraph BackendLayer["Backend Services & Security Controls"]
        API --> AuthSec["Helmet + Restricted CORS + Rate Limiters + JWT Auth"]
        AuthSec --> SQLiteDB[("SQLite DB (users, profiles, analyses, notifications, settings, verification_codes)")]
        AuthSec --> UploadsDir[("Private Authenticated Storage (uploads/ + *_overlay.png)")]
        AuthSec -->|"Optional OTP Reset"| SMTP["SMTP Mailer (Nodemailer)"]
        AuthSec -->|"child_process.spawn (PYTHON_BIN, 120s timeout)"| PyML["Python ML Sidecar (backend/ml/inference.py)"]
    end

    subgraph MLCore["PyTorch & OpenCV Pipeline (CPU)"]
        PyML --> UNetModel["3-Level U-Net (384x384 Grayscale -> instrument_unet.pth)"]
        PyML --> PCA["OpenCV CLAHE + Contour Filter + PCA Axis"]
        PyML --> Quality["OpenCV Laplacian Sharpness + Exposure Metrics"]
    end

    UNetModel -->|Overlay PNG + Probabilities| AuthSec
    AuthSec -->|"HTML Report (Nonce CSP) / Image Streams / JSON"| WebClient
    AuthSec -->|"PDF Metadata + On-Demand Image Streams"| AndroidClient
```

---

## 5. Folder Structure

```text
EndoVisionAI/
├── .github/workflows/
│   ├── all-tests.yml               # Primary 4-suite CI + consolidated Excel artifact bundler
│   ├── security-review.yml         # Standalone manual workflow_dispatch security assessment
│   └── deploy-and-test.yml         # Legacy manual Pages deploy workflow
├── app/                            # Native Android Jetpack Compose application (Gradle Kotlin DSL)
│   ├── build.gradle.kts
│   └── src/main/java/com/example/endovisionai/
│       ├── MainActivity.kt, AppNavigation.kt, NetworkService.kt
│       ├── HomeScreen.kt, UploadPage.kt, AIAnalysisScreen.kt, AnalysisScreen.kt
│       ├── FullReportScreen.kt, HistoryPage.kt, ClinicalAnalyticsScreen.kt
│       ├── NotificationsInboxScreen.kt, SettingsScreen.kt, SettingsSubpages.kt
│       └── LoginPage.kt, SignupPage.kt, CompleteProfilePage.kt, MyProfilePage.kt, ...
├── web/                            # React + TypeScript + Vite Web frontend
│   ├── vite.config.ts              # Runs dev server on port 3000
│   └── src/
│       ├── App.tsx, ThemeLangContext.tsx, i18n.ts
│       ├── services/api.ts
│       ├── utils/assessmentSummary.ts
│       └── components/             # Dashboard, XRayAnalyzer, ReportViewer, ClinicalAnalytics, ClinicalAlerts, Settings, Onboarding
├── backend/                        # Shared Node.js Express API & SQLite persistence
│   ├── server.js                   # Helmet, CORS allowlist, payload bounds, static bypass prevention
│   ├── routes.js                   # 21 /api endpoints + authenticated image/report serving + Python spawn
│   ├── db.js                       # SQLite schema initialization
│   ├── .env.example                # Sanitized environment template (never commit .env)
│   ├── test/routes.test.js         # Backend unit & security regression tests
│   └── ml/
│       ├── inference.py            # Production U-Net CPU inference + PCA + Image Quality metrics
│       ├── train_unet.py           # U-Net training script (BCE + Dice loss)
│       ├── requirements.txt        # Full ML & training requirements
│       ├── requirements-ci.txt     # Minimal CPU-only inference requirements for GitHub Actions CI
│       ├── models/instrument_unet.pth
│       └── dataset/                # Excluded from Git via .gitignore
├── selenium-tests/                 # Web E2E automation suite (328 test cases)
│   ├── tests/login-tests.js
│   └── reports/                    # Generated Excel reports (ignored by Git)
├── appium-tests/                   # Android E2E automation suite (322 test cases)
│   ├── tests/app-e2e-tests.js
│   └── reports/                    # Generated Excel reports (ignored by Git)
├── load-tests/                     # 100-VU x 60s concurrent load test runner & reports
│   ├── baseline-load-test.js
│   └── reports/
├── scripts/security/               # Stack-agnostic security automation & Excel report generator
│   ├── detect-stack.js, sast-scan.js, dependency-scan.js
│   ├── api-security-check.js, generate-reports.js, run-security-assessment.js
├── Vulnerability Test Results/     # Baseline & post-remediation security reports + Excel workbooks
└── build.gradle.kts / gradlew      # Root Android Gradle wrapper
```

---

## 6. Installation & Local Setup (Windows, Web & Android)

### Prerequisites

- **Node.js `20.x`** and `npm`
- **Python `3.11`** (`venv` + `pip`)
- **Java `17`** & **Android Studio / Android SDK** (with Platform Tools `adb` and API 34/35 SDK for Android builds)
- **Google Chrome** (for Web usage and headless Selenium tests)

### Step 1: Configure Backend Environment (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and generate a cryptographic `JWT_SECRET` (minimum 32 random bytes). Never commit `.env` to Git.

```powershell
Copy-Item backend\.env.example backend\.env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Configure the following keys in `backend/.env`:
- `PORT=5000`
- `JWT_SECRET=<generated_64_char_hex_secret>`
- `CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000`
- `PYTHON_BIN=C:\Users\<YOUR_USER>\...\EndoVisionAI\backend\ml\venv\Scripts\python.exe`
- `ML_TIMEOUT_MS=120000`
- `ENABLE_DEMO_SEED=false` *(keep `false` in production; optional in local development)*
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`: optional outbound SMTP configuration for password reset emails (stored privately in `.env` only).

### Step 2: Set Up Python ML Virtual Environment & Start Backend

```powershell
python -m venv backend\ml\venv
backend\ml\venv\Scripts\python.exe -m pip install --upgrade pip
backend\ml\venv\Scripts\pip.exe install -r backend\ml\requirements.txt

cd backend
npm install
npm start
```

Verify backend health at `http://localhost:5000/` and Python sidecar readiness via `GET http://localhost:5000/api/health/python`.

### Step 3: Set Up & Launch Web Application

```powershell
cd web
npm install
npm run dev
```

Vite serves the Web portal strictly on `http://localhost:3000` (`web/vite.config.ts`). For production builds:

```powershell
cd web
npm run lint
npm run build
```

### Step 4: Set Up & Run Android Application

1. Open the root directory (`EndoVisionAI`) in **Android Studio**, or build from PowerShell using Gradle:
   ```powershell
   .\gradlew.bat assembleDebug
   ```
   Output APK path: `app/build/outputs/apk/debug/app-debug.apk`.
2. **Backend connectivity (`NetworkService.kt`)**:
   - **Android Emulator:** Defaults automatically to `http://10.0.2.2:5000` (mapped to host `127.0.0.1:5000`).
   - **Physical Android Device (USB Debugging):** Defaults to `http://localhost:5000`. Run reverse port forwarding before launching:
     ```powershell
     adb reverse tcp:5000 tcp:5000
     ```

---

## 7. U-Net Model & OpenCV Computer Vision Pipeline

Implemented in `backend/ml/train_unet.py` and executed per upload by `backend/ml/inference.py` (`DEVICE = torch.device("cpu")`):

- **Network Architecture (`UNet`):**
  - Input: `384 × 384` single-channel grayscale radiograph normalized to `[0.0, 1.0]`.
  - Encoder: 3 `DoubleConv` blocks (`1 -> 16 -> 32 -> 64`) with `BatchNorm2d`, `ReLU`, and `MaxPool2d(2)`.
  - Bottleneck: `DoubleConv(64, 128)`.
  - Decoder: `ConvTranspose2d` upsampling with skip connections (`128 -> 64 -> 32 -> 16 -> 1x1 Conv`), yielding pixel-wise sigmoid probabilities thresholded at `>= 0.5`.
- **Training Configuration (`train_unet.py`):**
  - Trained on segmented pairs under `backend/ml/dataset/segmentation/` (`train`, `val`, `test`) using `WeightedRandomSampler` (`num_samples=52`), combined BCE + Dice loss (`calculate_loss`), `Adam(lr=0.001)`, batch size `2`, and `20` epochs.
  - Best validation Dice checkpoint saved to `backend/ml/models/instrument_unet.pth` and loaded strictly with `torch.load(..., weights_only=True)`.
- **Overlay & Mask Metrics (`inference.py`):**
  - Resizes predicted binary mask via nearest-neighbor interpolation back to original image dimensions and blends a red overlay (`70%` original + `30%` red highlight) saved alongside the upload (`<stem>_overlay.png`).
  - Reports `maskPixels`, `maskCoveragePercent`, connected-component `regionCount`, `largestRegionPixels`, `maxProbability`, and `meanMaskProbability`.
- **OpenCV PCA Tooth-Axis Orientation (`analyze_tooth_axis_pca`):**
  - Crops `8%` borders, applies CLAHE (`clipLimit=2.0`) and Gaussian blur, extracts contours above the `88th` intensity percentile, and filters candidates on area (`150 px` to `35%` ROI), elongation (`>= 2.2`), solidity (`>= 0.55`), and PCA eigenvalue ratio (`>= 3.5`).
  - Emits uncalibrated angle relative to the vertical axis, or `Axis Extraction Unsuccessful` with the specific geometric rejection reason.
- **Image Quality Assessment (`analyze_image_quality`):**
  - Computes original resolution, Laplacian sharpness variance, mean brightness, contrast standard deviation, 5th–95th percentile dynamic range, underexposure (`< 15`), and overexposure (`> 240`) percentages, deriving objective `Good`, `Moderate`, or `Poor` ratings.

---

## 8. Backend REST API Overview

All routes are served under `/api` (plus `GET /` root health banner) in `backend/routes.js` & `backend/server.js`:

| Category | Method & Endpoint | Auth Required | Purpose |
| --- | --- | --- | --- |
| **Root** | `GET /` | Public | Server liveness check |
| **Auth & Profile** | `POST /api/auth/register` | Public | Create clinician account |
| | `POST /api/auth/login` | Public (Rate-limited) | Issue signed JWT (`tokenVersion`-bound) |
| | `POST /api/auth/logout` | Bearer JWT | Increment `tokenVersion` to revoke active JWTs |
| | `GET /api/auth/me` | Bearer JWT | Fetch current user & profile metadata |
| | `POST /api/auth/profile` | Bearer JWT | Update clinician profile fields |
| | `POST /api/auth/profile-picture` | Bearer JWT (Upload limit) | Upload normalized clinician avatar |
| | `GET /api/auth/avatar/:userId` | Owner-scoped Auth | Serve authenticated clinician avatar |
| | `DELETE /api/auth/profile-picture` | Bearer JWT | Delete clinician avatar |
| | `POST /api/auth/forgot-password` | Public (Rate-limited) | Generate & email 6-digit OTP reset code |
| | `POST /api/auth/verify-code` | Public (Rate-limited) | Verify reset OTP (attempt-bounded) |
| | `POST /api/auth/reset-password` | Public (Rate-limited) | Reset password using verified OTP |
| **Settings & Alerts** | `GET /api/settings` | Bearer JWT | Load theme, language, FDI system, AI threshold |
| | `POST /api/settings` | Bearer JWT | Persist per-account user preferences |
| | `GET /api/notifications` | Bearer JWT | Fetch clinician notifications inbox |
| | `POST /api/notifications/read` | Bearer JWT | Mark notifications as read |
| **X-Ray & Reports** | `POST /api/xray/upload` | Bearer JWT (Upload limit) | Upload radiograph, execute `inference.py`, save analysis |
| | `GET /api/xray/history` | Bearer JWT | Paginated history (`limit`/`offset`) without image bloat |
| | `POST /api/xray/clear-history` | Bearer JWT | Clear user scan history & associated files |
| | `GET /api/xray/image/:id` | Owner Auth (`Bearer` or `?token=`) | Stream original radiograph or `_overlay.png` on demand |
| | `GET /api/xray/report/:id` | Owner Auth (`Bearer` or `?token=`) | Render escaped HTML/Print report with per-response CSP nonce |
| **System Health** | `GET /api/health/python` | Public (Redacted paths) | Verify Python interpreter, OpenCV/PyTorch imports & model availability |

---

## 9. Automated Testing & QA Suites

All automated tests run against **isolated temporary SQLite databases (`os.tmpdir()`) and isolated upload directories**, leaving `backend/endovision.db` untouched.

### Summary Comparison: Verified Local Results vs. GitHub Actions CI Status

| QA Suite | Command / Entry Point | Verified Local Result | GitHub Actions CI Status |
| --- | --- | --- | --- |
| **Backend Unit & Security Regression** | `cd backend && npm test` (`routes.test.js`) | **13 / 13 passed** *(recorded in security remediation summary)* | Runs during CI security/E2E setup |
| **Web E2E (Selenium + Chrome)** | `node selenium-tests/tests/login-tests.js` | **328 / 328 passed (100.00%)** across 12 modules (`89.63 s`) | Initial run failed on GPU CUDA disk exhaustion; fixed via `requirements-ci.txt` (**pending CI re-run**) |
| **Android E2E (Appium + UiAutomator2)** | `node appium-tests/tests/app-e2e-tests.js` | **322 / 322 passed (100.00%)** on physical `CPH2467` (`bd0197b2`) across 12 modules (`1094.51 s` combined) | Initial run failed on CUDA ML/dependency step; fixed with CPU wheels, disk cleanup & `adb install` (**pending CI re-run**) |
| **Security Assessment (SAST / DAST / SCA)** | `node scripts/security/run-security-assessment.js` | **93 / 100 score** (up from baseline **1 / 100**): **0 Critical, 1 High (npm install-time `tar`), 6 Medium (npm), 2 Low (app)**; 13/13 DAST passed; 0/29 PyPI OSV CVEs; Semgrep/Trivy/Gitleaks run in CI | Initial run failed on invalid `trivy-action@0.28.0` tag; fixed to `v0.36.0` SHA (**pending CI re-run**) |
| **Baseline Load Test (100 VUs × 60s)** | `node load-tests/baseline-load-test.js --vus 100 --duration 60` | **22,775 requests**, **379.58 req/sec**, **9.18 ms avg** (`20.3 ms` p95, `29.72 ms` p99, `65.36 ms` max), **0 errors (0%)** | **PASSED** in initial CI run; `mkdir -p` cleanup update pending re-run |

### Details of Local Verified Test Artifacts

- **Selenium Web E2E (`selenium-tests/reports/EndoVisionAI_Selenium_E2E_Report.xlsx`, executed `2026-12-10T07:54:22Z`):** Covered Onboarding & Entry (16), Login & Auth Validation (55), Signup & Complete Profile (60), Password Reset Flow (30), Protected Routes & Session (16), Dashboard & Navigation Shell (26), X-Ray Analyzer & Upload (32), Clinical History & Search (28), Diagnostic Report Viewer (16), Clinical Analytics & Alerts (18), Settings, Theme & I18n (19), and Responsive Overflow across `1920x1080`, `1366x768`, `768x1024`, `390x844` (12).
- **Appium Android E2E (`appium-tests/reports/EndoVisionAI_Appium_E2E_Report_Latest.xlsx`, executed `2026-12-10T14:30:26Z` on `CPH2467`):** Covered Welcome & Onboarding (18), Login & Auth (56), Signup & Profile (53), Password Reset (22), Dashboard & Bottom Nav (24), Upload X-Ray & Validation (26), AI Scan Result Screen (18), Full Report/PDF/Share (18), Clinical History & Search (26), Clinical Analytics & Alerts (20), Profile & Settings Subpages (23), and Multi-Account/Memory/Logcat Stability (18).
- **Security Reports (`Vulnerability Test Results/`):** Baseline (`./baseline/`) vs. remediated (`executive-summary.md`, `security-review.md`, `dependency-report.md`, `remediation-comparison.md`, `findings.xlsx`, `endpoint-inventory.xlsx`). Note that `Semgrep`, `Trivy`, and `Gitleaks` binaries were not installed locally on Windows and execute inside GitHub Actions.
- **Load Test Reports (`load-tests/reports/baseline-load-report.md` & `baseline-load-report.xlsx`):** Validated `GET /api/auth/me` (4,572 reqs), `GET /api/xray/history` (5,702 reqs), `GET /api/notifications` (3,404 reqs), `GET /api/settings` (3,403 reqs), `GET /api/xray/image/:id` (3,413 reqs), `GET /api/xray/report/:id` (1,140 reqs), and `GET /` (1,141 reqs) with `0` HTTP errors.

---

## 10. GitHub Actions CI & Excel Report Artifacts

### Configured Workflows

1. **`.github/workflows/all-tests.yml` (`EndoVision AI — Full 4-Suite CI & Excel Reports`)**
   - Triggers on `push` (`main`, `master`, `develop`), `pull_request` (`main`, `master`), and `workflow_dispatch` (configurable `load_test_vus`, `load_test_duration_sec`, `fail_on_critical_security`).
   - Uses `backend/ml/requirements-ci.txt` (`torch==2.15.0+cpu`, `torchvision==0.29.1+cpu`, `numpy==1.26.4`, `opencv-python-headless==4.9.0.80`) with `pip --no-cache-dir` and runs an automated U-Net CPU smoke check prior to E2E suites.
   - Runs 4 test jobs in parallel (`selenium-e2e-tests`, `appium-e2e-tests` via `reactivecircus/android-emulator-runner@v2`, `security-assessment` with `gitleaks-action@v2`, `semgrep`, `pip-audit`, and `aquasecurity/trivy-action` pinned to `ed142fd0673e97e23eac54620cfb913e5ce36c25` / `v0.36.0`, and `baseline-load-test`), followed by `bundle-excel-reports` (`if: always()`).
2. **`.github/workflows/security-review.yml`**
   - Standalone manual (`workflow_dispatch`) security assessment workflow using the same pinned Trivy `v0.36.0` commit SHA, Gitleaks, Semgrep, `npm audit`, `pip-audit`, and isolated Express DAST checks.

### How to Download Excel (`.xlsx`) Reports from GitHub Actions

1. Open your repository on GitHub and click the **Actions** tab.
2. Select the latest **EndoVision AI — Full 4-Suite CI & Excel Reports** workflow run.
3. Scroll down to the **Artifacts** section at the bottom of the workflow summary page:
   - Download **`all-test-excel-reports`** to get a single consolidated `.zip` containing every generated `.xlsx` workbook from all four suites (alongside a step-summary completeness checklist showing `[OK]` / `[MISSING]` per report).
   - Or download individual suite artifacts directly:
     - `selenium-excel-report` (`EndoVisionAI_Selenium_E2E_Report.xlsx`)
     - `appium-excel-report` (`EndoVisionAI_Appium_E2E_Report.xlsx`)
     - `security-excel-reports` (`findings.xlsx`, `endpoint-inventory.xlsx`, and Markdown reports)
     - `load-test-excel-report` (`baseline-load-report.xlsx`, `.md`, `.json`)

---

## 11. Clinical Limitations & Security Precautions

### Clinical Limitations

- **Experimental Research Scope:** The U-Net model is trained solely for experimental separated-instrument segmentation highlights. EndoVision AI does **not** detect or validate root canal transportation, ledge formation, root fractures, apical periodontitis, or clinical tooth alignment risk.
- **Probability Interpretation:** `Max Pixel Probability` represents raw U-Net sigmoid pixel confidence at `384 × 384` inference resolution—**not** clinical diagnostic sensitivity, specificity, or confirmed disease likelihood.
- **Uncalibrated Geometry:** OpenCV PCA tooth-axis orientation is measured relative to the image vertical axis without anatomical landmarks or radiograph bitewing/sensor calibration, and reports `Axis Extraction Unsuccessful` whenever contour quality thresholds fail.
- **Mandatory Clinician Review:** Every report carries an explicit clinical verification notice; licensed dental practitioners remain solely responsible for diagnosis and treatment planning.

### Security Precautions

- **Environment Secrets:** Store `JWT_SECRET` and SMTP credentials exclusively in `backend/.env` (or GitHub Actions Secrets when enabled). Rotate any SMTP app password or token before deployment if ever used in local development.
- **Git Exclusions (`.gitignore`):** `.env*`, SQLite databases (`*.db*`), patient `uploads/`, `backend/ml/dataset/`, `backend/ml/venv/`, `node_modules/`, build outputs, APKs, and local historical test artifacts are excluded from version control so patient scans and secrets are never pushed.
- **Production Mode:** Set `NODE_ENV=production` and `ENABLE_DEMO_SEED=false` outside local testing so the default seeded demonstration clinician profile is never created automatically.
- **Residual Low Findings:** As documented in `Vulnerability Test Results/remediation-comparison.md`, read-only media/report endpoints (`GET /api/xray/image/:id` and `GET /api/xray/report/:id`) accept owner-scoped JWT `?token=` query parameters alongside `Authorization` headers to preserve browser `<img>` and print compatibility.
