# One-time, locally applied stack. Creates (1) the remote-state backends for both clouds and
# (2) the OIDC identities GitHub Actions uses to reach Azure and AWS (no stored cloud credentials).
# Its own state is local on purpose (chicken-and-egg); it contains no secrets.
terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.10" }
    azuread = { source = "hashicorp/azuread", version = "~> 3.0" }
    aws     = { source = "hashicorp/aws", version = "~> 5.81" }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}
provider "azuread" {}
provider "aws" { region = var.aws_region }

data "azurerm_subscription" "current" {}
data "azurerm_client_config" "current" {}
data "aws_caller_identity" "current" {}

# ---------- Azure: state storage ----------
resource "azurerm_resource_group" "state" {
  name     = "rg-fisim-tfstate"
  location = var.location
}

resource "azurerm_storage_account" "state" {
  name                            = var.azure_state_storage_name
  resource_group_name             = azurerm_resource_group.state.name
  location                        = azurerm_resource_group.state.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
  min_tls_version                 = "TLS1_2"
}

resource "azurerm_storage_container" "state" {
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.state.id
  container_access_type = "private"
}

# ---------- AWS: state bucket (native S3 locking, Terraform >= 1.10) ----------
resource "aws_s3_bucket" "state" {
  bucket = var.aws_state_bucket
}
resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# ---------- Azure: GitHub OIDC identity ----------
resource "azuread_application" "github" {
  display_name = "fisim-github-actions"
}
resource "azuread_service_principal" "github" {
  client_id = azuread_application.github.client_id
}
resource "azuread_application_federated_identity_credential" "main" {
  application_id = azuread_application.github.id
  display_name   = "github-main"
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = "repo:${var.github_repo}:ref:refs/heads/main"
  audiences      = ["api://AzureADTokenExchange"]
}
resource "azuread_application_federated_identity_credential" "pr" {
  application_id = azuread_application.github.id
  display_name   = "github-pull-request"
  issuer         = "https://token.actions.githubusercontent.com"
  subject        = "repo:${var.github_repo}:pull_request"
  audiences      = ["api://AzureADTokenExchange"]
}
resource "azurerm_role_assignment" "contributor" {
  scope                = data.azurerm_subscription.current.id
  role_definition_name = "Contributor"
  principal_id         = azuread_service_principal.github.object_id
}
resource "azurerm_role_assignment" "uaa" {
  scope                = data.azurerm_subscription.current.id
  role_definition_name = "User Access Administrator"
  principal_id         = azuread_service_principal.github.object_id
}
resource "azurerm_role_assignment" "state_blob" {
  scope                = azurerm_storage_account.state.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azuread_service_principal.github.object_id
}

# ---------- AWS: GitHub OIDC role ----------
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "repo:${var.github_repo}:ref:refs/heads/main",
        "repo:${var.github_repo}:pull_request",
      ]
    }
  }
}

resource "aws_iam_role" "github" {
  name               = "fisim-github-actions"
  assume_role_policy = data.aws_iam_policy_document.trust.json
}

# Scoped to the services this project uses (not AdministratorAccess).
data "aws_iam_policy_document" "deploy" {
  statement {
    actions   = ["s3:*", "lambda:*", "iam:*", "secretsmanager:*", "logs:*", "budgets:*"]
    resources = ["*"]
  }
}
resource "aws_iam_role_policy" "deploy" {
  name   = "fisim-deploy"
  role   = aws_iam_role.github.id
  policy = data.aws_iam_policy_document.deploy.json
}
