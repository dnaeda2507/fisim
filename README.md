# Fişim — Expense & Receipt Tracker

Small multi-cloud web app (Azure + AWS). Work in progress.

## Structure
- `frontend/` React + Vite (Azure Static Web Apps)
- `api/` Node/TypeScript REST API (Azure)
- `lambda/` AWS Lambda triggered by S3 upload
- `infra/` Terraform (`bootstrap`, `azure`, `aws`)
- `.github/workflows/` CI/CD
