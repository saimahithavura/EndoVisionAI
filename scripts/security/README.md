# EndoVision AI — Backend Security Assessment & DevSecOps Toolkit

Reusable, stack-agnostic security assessment scripts and CI/CD automation workflow.

## Supported Backend Stacks

`scripts/security/detect-stack.js` automatically detects and inventories endpoints across:
- **Node.js**: Express, NestJS, Fastify, Koa
- **Java / Kotlin**: Spring Boot (`pom.xml`, `build.gradle`, `@RestController`, `@RequestMapping`)
- **Python**: Django, FastAPI, Flask, ML sidecars (`requirements.txt`, `pyproject.toml`)
- **PHP**: Laravel (`composer.json`, `routes/api.php`)
- **C# / .NET**: ASP.NET Core (`*.csproj`, `[ApiController]`)
- **Go**: `net/http`, Gin, Echo, Fiber (`go.mod`)
- **Ruby**: Ruby on Rails (`Gemfile`, `config/routes.rb`)

## Setup Instructions

### 1. Local Execution

Install the workbook generator dependency once:

```bash
cd scripts/security
npm install
```

Run the full automated pipeline (backend discovery, SAST, dependency normalization, isolated non-destructive DAST, and report generation):

```bash
node scripts/security/run-security-assessment.js --root . --out-dir "Vulnerability Test Results"
```

Add `--fail-on-critical` to fail CI/local gates only when Critical vulnerabilities exist (`exit 2`), or `--target https://staging.example.com` to run read-only DAST probes against a staging API URL instead of spawning an isolated Node instance.

### 2. Individual Scripts

- `detect-stack.js --root . --out discovery.json` — Backend & API discovery
- `sast-scan.js --root . [--semgrep-json file] [--gitleaks-json file] --out sast.json` — SAST + secret/config scanning
- `dependency-scan.js --root . [--npm-audit file] [--python-osv file] [--trivy-json file] --out deps.json` — Dependency CVE/GHSA normalization
- `api-security-check.js (--spawn-isolated-node backend/server.js | --target <url> --read-only) --out dast.json` — Non-destructive API security probes
- `generate-reports.js --root . --discovery ... --sast ... --deps ... [--dast ...] --out-dir "Vulnerability Test Results" [--fail-on-critical]` — Builds Markdown reports & `.xlsx` workbooks

### 3. GitHub Actions CI Integration

`.github/workflows/security-review.yml` runs automatically on `push`, `pull_request`, and `workflow_dispatch`:
- Auto-detects the backend framework
- Runs Gitleaks, Semgrep, Trivy, native package audits, portable SAST, and isolated/staging API probes
- Uploads `Vulnerability Test Results/` as a downloadable artifact
- Publishes `executive-summary.md` to `$GITHUB_STEP_SUMMARY`
- Fails the build **only on Critical vulnerabilities**
