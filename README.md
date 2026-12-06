# LienNavigator Lambda

Deploys the **job worker** that runs bulk work inside Lambda.

## Correct architecture

```text
FE → API creates job → invoke Lambda({ jobId }) → 202 { jobId }
              ↓
     Lambda runs processJob(jobId)
              ↓
     handlers[job.type] (PDFs via API2PDF, zip, S3)
              ↓
FE polls GET /jobs/:id → signed download URL
```

- API: validate, create job, enqueue only  
- Lambda: **does the work** (not an HTTP callback to the API)  
- New jobs: add runner in backend `modules/jobs/runners/` + redeploy worker  

## Deploy

Needs sibling `../liennavigator-backend` and AWS CLI.

```bash
pnpm deploy:dev
pnpm deploy:prod
pnpm zip
```

**AWS handler:** `index.handler`  
**Timeout:** 5 minutes · **Memory:** 1024 MB+

## Lambda environment (Dev + Prod)

| File | AWS function | S3 prefix |
|---|---|---|
| `.env.dev` | `LienNavigator-jobs-dev` | `LienNavigator/jobs/dev` |
| `.env.prod` | `LienNavigator-jobs-prod` | `LienNavigator/jobs/prod` |

Fill each file, then paste into that function’s **Configuration → Environment variables**.

```bash
MONGODB_URI=
API2PDF_KEY=
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-4-6
JOBS_ARTIFACT_BUCKET=liennavigator-private-bucket
JOBS_ARTIFACT_PREFIX=LienNavigator/jobs/dev   # or .../prod
```

### Property-eval Lambda (preferred for AI)

Dedicated Claude + PDF worker (backend only starts + persists):

```bash
pnpm zip:property-eval
pnpm deploy:property-eval:dev
pnpm deploy:property-eval:prod
```

Functions: `LienNavigator-property-eval-dev` / `LienNavigator-property-eval-prod`  
Env on that Lambda: `ANTHROPIC_API_KEY`, optional `ANTHROPIC_MODEL`.

Backend env:

```bash
PROPERTY_EVAL_LAMBDA_FUNCTION_NAME=LienNavigator-property-eval-dev
API_BASE_URL=https://your-api-host
INTERNAL_INTEGRATION_API_KEY=...   # webhook auth (Authorization header)
ANTHROPIC_API_KEY=...              # only needed for local inline fallback
```

Do **not** set `AWS_REGION` / `AWS_ACCESS_KEY` on Lambda (reserved). S3 uses the function role.


## Backend `.env`

```bash
ENABLE_BACKGROUND_JOBS=false
JOBS_LAMBDA_FUNCTION_NAME=LienNavigator-jobs-dev
JOBS_ARTIFACT_BUCKET=liennavigator-private-bucket
JOBS_ARTIFACT_PREFIX=LienNavigator/jobs/dev
API2PDF_KEY=   # already used for sync certs
ANTHROPIC_API_KEY=   # required for AI evaluation (also set on Lambda)
```

Local day-to-day: keep `ENABLE_BACKGROUND_JOBS=false` (inline jobs, including AI).  
To use Lambda: `ENABLE_BACKGROUND_JOBS=true` (and do **not** set `JOBS_RUN_INLINE`).
