# EndoVision AI — Baseline Load Testing

Runs **100 concurrent virtual users** continuously for **60 seconds** against an isolated Express + SQLite backend instance (`os.tmpdir()` DB & uploads) so production data is never altered.

## Usage

```bash
node load-tests/baseline-load-test.js
```

Optional flags:
- `--vus 100` — Number of concurrent virtual users
- `--duration 60` — Test duration in seconds
- `--think-min 150 --think-max 350` — Per-request client pacing range in milliseconds
- `--target http://127.0.0.1:5000` — Run against an already running non-production target

## Reports Generated

Saved inside `load-tests/reports/`:
- `baseline-load-report.md`
- `baseline-load-results.json`
- `baseline-load-report.xlsx`
