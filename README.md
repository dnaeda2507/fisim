# Fişim — Personal Income & Expense Tracker

Fişim lets a user record income and expenses, attach a receipt (JPEG/PNG/PDF) to each entry and see a monthly analysis
(income vs. expense, net balance, expense breakdown by category). It is a small app on purpose: the goal of the project
is the **multi-cloud architecture** (Azure + AWS), Infrastructure as Code and CI/CD.

- **Demo video (YouTube, unlisted):** https://youtu.be/vy0f6yIlPy8
- **Live URL:** https://witty-grass-0ed75ec03.3.azurestaticapps.net (only while the environment is up; destroyed after grading/recording)
- **Regions:** AWS `eu-north-1` (Stockholm, the only region the student account may use); Azure Cosmos DB + App Service in
  `swedencentral` (the only nearby region where this subscription had F1 quota and Cosmos capacity), Key Vault and Static Web App in `westeurope`.

## Architecture

```mermaid
flowchart LR
  U[User browser] -->|1. sign in| E[Microsoft Entra ID]
  U -->|2. HTTPS + Bearer token| API
  U -->|GA4 events| GA[Google Analytics 4]
  subgraph Azure
    SWA[Static Web Apps<br/>React frontend]
    API[App Service F1<br/>Node/TypeScript API]
    DB[(Cosmos DB<br/>free tier)]
    KV[Key Vault]
    E
  end
  subgraph AWS
    S3[(S3 private bucket<br/>receipts)]
    L[Lambda<br/>receipt validator]
    SM[Secrets Manager]
  end
  SWA --- U
  API -->|managed identity| DB
  API -->|managed identity| KV
  API -->|3. presigned URL| U
  U -->|4. PUT receipt| S3
  S3 -->|5. ObjectCreated event| L
  L -->|reads shared key| SM
  L -->|6. POST /internal/receipts/processed| API
```

**Receipt flow:** the API issues a short-lived presigned URL → the browser uploads straight to S3 → S3 triggers the Lambda
→ the Lambda checks size and file signature (magic bytes) and calls the Azure API → the API stores `verified`/`rejected`
in Cosmos DB, which the UI shows next to the entry.

### Which component runs where, and why

| Requirement | Component | Cloud | Why |
|---|---|---|---|
| Web interface | React + Vite on Static Web Apps (Free) | Azure | Free, static, scales to zero |
| Backend | Node/TypeScript API on App Service (F1) | Azure | Free plan; native Entra ID + managed identity |
| Database | Cosmos DB (free tier, Entra-only access) | Azure | Free 1000 RU/s + 25 GB; no keys exist |
| Authentication | Microsoft Entra ID (MSAL in the SPA, JWT validation in the API) | Azure | Required; tokens verified against Entra JWKS (issuer, audience, expiry) |
| Secrets (Azure) | Key Vault (RBAC) | Azure | API reads AWS key + shared key at start-up with its managed identity |
| Object storage | S3, all public access blocked, SSE | AWS | Second cloud hosts a real component; presigned URLs |
| Serverless function | Lambda on `s3:ObjectCreated:*` | AWS | Event-driven (not HTTP), scales to zero, free tier |
| Secrets (AWS) | Secrets Manager | AWS | Lambda reads the shared API key at runtime |
| Analytics | GA4 (`login_click`, `add_transaction`, `upload_receipt`) | Google | Required |
| IaC | Terraform, one stack per cloud, remote state | both | Required |
| CI/CD | GitHub Actions with OIDC (no stored cloud credentials) | GitHub | Required |

**How the clouds talk:** Azure → AWS (API signs S3 URLs with a least-privilege IAM user whose key lives in Key Vault)
and AWS → Azure (Lambda calls the API with a shared key stored in Secrets Manager and Key Vault).

## Repository layout

```
api/        Node/TypeScript REST API (Express)
lambda/     AWS Lambda (S3-triggered receipt validator)
frontend/   React + Vite SPA
infra/
  bootstrap/  one-time: state backends + GitHub OIDC identities (local state)
  aws/        S3, Lambda, Secrets Manager, IAM, budget       (remote state in S3)
  azure/      Cosmos DB, Key Vault, App Service, Static Web App, budget (remote state in Azure Storage)
.github/workflows/  ci.yml (PR) and deploy.yml (main)
```

## Secrets

No secret is in the code or history. The API reads `aws-access-key-id`, `aws-secret-access-key` and `lambda-api-key`
from **Key Vault** with its managed identity; Cosmos DB has local (key) auth disabled; the Lambda reads its key from
**Secrets Manager**. App settings contain only non-secret values. GitHub holds only non-secret identifiers
(client IDs, ARNs) as repository *variables*. Terraform state is stored encrypted in private storage and contains the
generated secrets, so it must never be made public.

## Created by hand (not Terraform) and why

| Item | Why it is manual |
|---|---|
| Azure + AWS accounts, budget alerts (USD 5) **before** building | Must exist before any Terraform can run (budgets are also defined in Terraform) |
| `infra/bootstrap` apply (run once, locally) | Chicken-and-egg: creates the remote-state storage and the OIDC identities CI needs |
| Entra ID app registrations: **SPA** (redirect URI = Static Web App URL), **API** (scope `access_as_user`) and **GitHub CI** identity with federated credentials (`infra/bootstrap/entra-github-oidc.ps1`) | The university tenant forbids creating app registrations from Terraform (HTTP 403 "not the owner") and the portal blade is blocked, so they were created once with `az ad app create` / `az rest` |
| GitHub OIDC subject: federated credentials use GitHub's newer `repo:owner@<id>/repo@<id>` format | The token's `sub` embeds immutable owner/repo ids; the AWS trust policy accepts both formats with wildcards, the Entra credentials use the exact value (`-SubjectRepo` parameter) |
| AWS account upgraded from "Free plan" and restricted to one region | AWS organization SCPs blocked S3/Lambda creation until the plan was upgraded; only `eu-north-1` is allowed |
| GA4 property and measurement ID | Google Analytics has no Terraform support for this account setup |
| GitHub repository variables | Values come from the bootstrap output |
| Demo video | n/a |

## How to deploy

Prerequisites: Terraform ≥ 1.10, Azure CLI, AWS CLI, Node 20; `az login` and AWS credentials for the one-time bootstrap.

1. **Budgets:** create a USD 5 budget alert in both accounts.
2. **Entra ID:** register the API app (expose scope `access_as_user`, Application ID URI `api://<client-id>`) and the SPA app
   (single-page application, redirect URI added after step 6; grant it the API scope). Create the GitHub CI identity with
   `infra/bootstrap/entra-github-oidc.ps1 -Repo owner/repo [-SubjectRepo "owner@<id>/repo@<id>"]` (see the table above).
3. **GA4:** create a property and copy the measurement ID (`G-…`).
4. **Bootstrap (once):**
   ```bash
   cd infra/bootstrap
   cp terraform.tfvars.example terraform.tfvars   # fill in (file is git-ignored)
   terraform init && terraform apply
   ```
5. **GitHub → Settings → Secrets and variables → Actions → Variables**, add: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_SUBSCRIPTION_ID`, `AWS_ROLE_ARN`, `AWS_REGION`, `TFSTATE_AZURE_RG`, `TFSTATE_AZURE_STORAGE`, `TFSTATE_AWS_BUCKET`
   (all printed by bootstrap), plus `API_APP_NAME` (globally unique), `API_CLIENT_ID`, `SPA_CLIENT_ID`, `GA_ID`, `BUDGET_EMAIL`.
6. **Deploy:** push to `main` (or run *Deploy* manually). The `aws` job applies the AWS stack, then the `azure` job applies
   the Azure stack, deploys the API and the frontend. Add the printed Static Web App URL as the SPA redirect URI in Entra ID.
7. **Pull requests** run type-checks, tests, builds, `terraform fmt`, `validate` and `plan` for both stacks.
8. **Tear down after the demo:** run the manual workflow *Destroy (manual)* (Actions → Run workflow → type `destroy`). It runs
   `terraform destroy` for `infra/azure` first and then `infra/aws` (Azure reads the AWS state), using the same OIDC identity.
   `infra/bootstrap` (state storage + OIDC identities, free) can be destroyed locally last with `terraform destroy`.

Local development: copy `api/.env.example` and `frontend/.env.example` to untracked `.env` files, then `npm run dev` in each.

## Cost

Everything runs on free tiers / free offers: Static Web Apps Free, App Service F1, Cosmos DB free tier, Key Vault
(cents per 10k operations), S3 + Lambda + Secrets Manager (≈ USD 0.40/month per secret, only while deployed).
**Estimated cost: < USD 2 for the whole project; destroyed after the demo.** Budget alerts: USD 5 on both accounts.

### Actual cost (screenshots taken on 13 Dec 2026, after the full deployment was running)

- **Azure:** USD 0.00 incurred, USD 200 student credit untouched; both USD 5 budgets (`fisim-budget` on the subscription and
  `fisim-monthly` on the resource group, created by Terraform) show USD 0.00 / 0 %.

  ![Azure budgets](docs/cost-azure.png)
  ![Azure cost overview](docs/cost-azure-overview.png)

- **AWS:** month-to-date cost USD 0.00 (last month's total was USD 0.16, before this project was deployed).

  ![AWS billing](docs/cost-aws.png)

  Both USD 5 budgets exist in AWS too (`fisim-budget` created by hand before building, `fisim-monthly` by Terraform), spend USD 0.00:

  ![AWS budgets](docs/cost-aws-budgets.png)

Total real cost so far: **USD 0.00**, far below the USD 30 limit. The environment is destroyed with `terraform destroy` after the recording.

## What I would improve

- Replace the IAM user key with Azure-to-AWS federation (managed identity → `AssumeRoleWithWebIdentity`), removing the last long-lived key.
- Use a read-only role for PR `terraform plan`, and tighten the S3 CORS origin to the Static Web App URL.
- Read the amount from the receipt automatically (AWS Textract) and add a monthly summary timer function.

## Team contributions

| Member | Contribution |
|---|---|
| **Eda Dana** (sole member) | Everything: idea and architecture; React frontend with Entra ID sign-in and GA4; Node/TypeScript API with Entra token validation; Cosmos DB, S3 and Lambda integration; all Terraform (bootstrap, AWS, Azure) with remote state; GitHub Actions CI/CD with OIDC; account, budget, Entra and GA4 setup; demo video. |
