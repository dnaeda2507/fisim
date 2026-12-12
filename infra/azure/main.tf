terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.10" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
    aws     = { source = "hashicorp/aws", version = "~> 5.81" }
  }
  backend "azurerm" {} # configured with -backend-config (see backend.hcl.example)
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}
provider "aws" { region = var.aws_region } # only used by the remote-state data source below

data "azurerm_client_config" "current" {}

# Outputs of the AWS stack (bucket name, IAM key for presigning, shared Lambda key).
data "terraform_remote_state" "aws" {
  backend = "s3"
  config = {
    bucket = var.aws_state_bucket
    key    = "aws/terraform.tfstate"
    region = var.aws_region
  }
}

resource "random_string" "suffix" {
  length  = 5
  upper   = false
  special = false
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${var.name}"
  location = var.location
}

# ---------- Database: Cosmos DB (free tier, Entra-only access) ----------
resource "azurerm_cosmosdb_account" "main" {
  name                         = "${var.name}-cosmos-${random_string.suffix.result}"
  location                     = azurerm_resource_group.main.location
  resource_group_name          = azurerm_resource_group.main.name
  offer_type                   = "Standard"
  kind                         = "GlobalDocumentDB"
  free_tier_enabled            = true
  local_authentication_enabled = false # no account keys exist; the API uses its managed identity
  consistency_policy { consistency_level = "Session" }
  geo_location {
    location          = azurerm_resource_group.main.location
    failover_priority = 0
  }
}
resource "azurerm_cosmosdb_sql_database" "main" {
  name                = "fisim"
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  throughput          = 400
}
resource "azurerm_cosmosdb_sql_container" "transactions" {
  name                  = "transactions"
  resource_group_name   = azurerm_resource_group.main.name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths   = ["/userId"]
  partition_key_version = 2
}

# ---------- Key Vault ----------
resource "azurerm_key_vault" "main" {
  name                       = "kv-${var.name}-${random_string.suffix.result}"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
  purge_protection_enabled   = false
}
resource "azurerm_role_assignment" "kv_deployer" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}
resource "time_sleep" "rbac" {
  depends_on      = [azurerm_role_assignment.kv_deployer]
  create_duration = "60s"
}
resource "azurerm_key_vault_secret" "aws_access_key_id" {
  name         = "aws-access-key-id"
  value        = data.terraform_remote_state.aws.outputs.api_access_key_id
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.rbac]
}
resource "azurerm_key_vault_secret" "aws_secret_access_key" {
  name         = "aws-secret-access-key"
  value        = data.terraform_remote_state.aws.outputs.api_secret_access_key
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.rbac]
}
resource "azurerm_key_vault_secret" "lambda_api_key" {
  name         = "lambda-api-key"
  value        = data.terraform_remote_state.aws.outputs.lambda_api_key
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.rbac]
}

# ---------- Frontend: Static Web App (free) ----------
resource "azurerm_static_web_app" "web" {
  name                = "swa-${var.name}-${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.main.name
  location            = var.swa_location
  sku_tier            = "Free"
  sku_size            = "Free"
}

# ---------- Backend: App Service (F1 free) ----------
resource "azurerm_service_plan" "api" {
  name                = "plan-${var.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  os_type             = "Linux"
  sku_name            = "F1"
}
resource "azurerm_linux_web_app" "api" {
  name                = var.api_app_name
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  service_plan_id     = azurerm_service_plan.api.id
  https_only          = true
  identity { type = "SystemAssigned" }
  site_config {
    always_on        = false # not available on the free plan
    app_command_line = "node dist/index.js"
    application_stack { node_version = "20-lts" }
  }
  # Only non-secret settings. Secrets are read from Key Vault by the app at start-up.
  app_settings = {
    ENTRA_TENANT_ID                = data.azurerm_client_config.current.tenant_id
    ENTRA_API_CLIENT_ID            = var.api_client_id
    ALLOWED_ORIGIN                 = "https://${azurerm_static_web_app.web.default_host_name}"
    COSMOS_ENDPOINT                = azurerm_cosmosdb_account.main.endpoint
    COSMOS_DATABASE                = azurerm_cosmosdb_sql_database.main.name
    KEY_VAULT_URL                  = azurerm_key_vault.main.vault_uri
    S3_BUCKET                      = data.terraform_remote_state.aws.outputs.bucket
    AWS_REGION                     = data.terraform_remote_state.aws.outputs.region
    SCM_DO_BUILD_DURING_DEPLOYMENT = "false"
  }
}
resource "azurerm_role_assignment" "api_kv" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_linux_web_app.api.identity[0].principal_id
}
resource "azurerm_cosmosdb_sql_role_assignment" "api" {
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  role_definition_id  = "${azurerm_cosmosdb_account.main.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002" # Built-in Data Contributor
  principal_id        = azurerm_linux_web_app.api.identity[0].principal_id
  scope               = azurerm_cosmosdb_account.main.id
}

# ---------- Cost guard ----------
resource "azurerm_consumption_budget_resource_group" "monthly" {
  name              = "${var.name}-monthly"
  resource_group_id = azurerm_resource_group.main.id
  amount            = 5
  time_grain        = "Monthly"
  time_period { start_date = var.budget_start_date }
  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }
}
