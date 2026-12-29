<p align="center">
  <img src="docs/assets/tailorlens-logo.png" width="96" height="96" alt="TailorLens Logo" />
</p>

# TailorLens

Cross-platform mobile body measurement & garment size recommendation platform (**iOS & Android**).

## Live Deployments (Render)

| Service | URL | Health Check |
| --- | --- | --- |
| **Orchestration API (`apps/api`)** | https://tailorlens-api.onrender.com | https://tailorlens-api.onrender.com/health |
| **CV Worker (`services/cv-worker`, mock mode)** | https://tailorlens-sizeanalyzer.onrender.com | https://tailorlens-sizeanalyzer.onrender.com/health |
| **Android APK (GitHub Releases)** | https://github.com/tejamanchem/TailorLens-SizeAnalyzer/releases | Built automatically via `.github/workflows/android-apk.yml` |

## Delivered Modules

| Deliverable | Path |
| --- | --- |
| **2. PostgreSQL Schema & Canonical Size Charts** | [001_initial_schema.sql](packages/db/migrations/001_initial_schema.sql), [001_size_charts_seed.sql](packages/db/seeds/001_size_charts_seed.sql) |
| **3. OpenAPI 3.1 & Event Contracts** | [tailorlens.yaml](packages/contracts/openapi/tailorlens.yaml), [events.ts](packages/contracts/src/events.ts) |
| **4A. Sizing Conversion & Fit-Mapping Engine (TS)** | [packages/sizing-engine/](packages/sizing-engine/) |
| **4B. Mocked Python FastAPI CV Worker** | [services/cv-worker/](services/cv-worker/) |
| **4C. Mobile App Screens (RN + TS)** | [apps/mobile/](apps/mobile/) (Onboarding, Capture, Processing, Results, Profiles/History) |
| **4D. Orchestration API (Fastify + TS)** | [apps/api/](apps/api/) (Consent gate, signed URLs, async pipeline, SSE, collar override) |
| **5. Privacy & Security Checklist** | [PRIVACY_SECURITY_CHECKLIST.md](docs/PRIVACY_SECURITY_CHECKLIST.md) |

## Quick Local Verification

Run the TypeScript unit & pipeline tests directly with Node 24+ (zero install needed):

```bash
node --test packages/sizing-engine/test/engine.test.ts apps/mobile/test/capture.test.ts apps/api/test/pipeline.test.ts
```

Run the mocked Python FastAPI CV worker locally:

```bash
cd services/cv-worker
python -m pip install -e ".[dev]"
uvicorn cv_worker.main:app --reload --port 8000
```

Test `/internal/v1/analyze`:

```bash
curl -X POST http://localhost:8000/internal/v1/analyze \
  -H "Content-Type: application/json" \
  -H "X-Internal-API-Key: dev-internal-hmac-secret" \
  -d '{"scanId":"scan-001","profileId":"prof-001","sizingBlock":"male","heightAnchorCm":178}'
```

Boot local PostgreSQL, Redis, MinIO, and CV worker via Docker:

```bash
docker compose -f infra/docker-compose.yml up -d
```
