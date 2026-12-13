# One-time, manual step (listed in the README): creates the Entra app registration that GitHub Actions
# signs in as through OIDC (no stored secret). Terraform (bootstrap) then grants it Azure roles.
#
# Usage:  powershell -ExecutionPolicy Bypass -File .\entra-github-oidc.ps1 -Repo "owner/repo"
param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [string]$Name = "fisim-github-ci",
  # Subject prefix as it appears in the GitHub OIDC token. Newer repos use "owner@<id>/repo@<id>"
  # (e.g. "dnaeda2507@147548269/fisim@1494800896"); defaults to the plain "owner/repo".
  [string]$SubjectRepo = $Repo
)
$ErrorActionPreference = "Stop"

$appId = az ad app create --display-name $Name --sign-in-audience AzureADMyOrg --query appId -o tsv
Write-Host "App registration created: $appId"
az ad sp create --id $appId --query id -o tsv | Out-Null
Write-Host "Service principal created"

$subjects = @{
  "github-main"         = "repo:${SubjectRepo}:ref:refs/heads/main"
  "github-pull-request" = "repo:${SubjectRepo}:pull_request"
}
foreach ($cred in $subjects.GetEnumerator()) {
  $body = @{
    name      = $cred.Key
    issuer    = "https://token.actions.githubusercontent.com"
    subject   = $cred.Value
    audiences = @("api://AzureADTokenExchange")
  } | ConvertTo-Json
  $file = Join-Path $env:TEMP "fic-$($cred.Key).json"
  [IO.File]::WriteAllText($file, $body)
  az ad app federated-credential create --id $appId --parameters "@$file" --query name -o tsv
}
Write-Host ""
Write-Host "Done. AZURE_CLIENT_ID = $appId"
