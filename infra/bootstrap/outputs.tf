# Copy these into GitHub: Settings > Secrets and variables > Actions > Variables (none are secret).
output "AZURE_CLIENT_ID" { value = data.azuread_service_principal.github.client_id }
output "AZURE_TENANT_ID" { value = data.azurerm_client_config.current.tenant_id }
output "AZURE_SUBSCRIPTION_ID" { value = data.azurerm_subscription.current.subscription_id }
output "AWS_ROLE_ARN" { value = aws_iam_role.github.arn }
output "TFSTATE_AZURE_RG" { value = azurerm_resource_group.state.name }
output "TFSTATE_AZURE_STORAGE" { value = azurerm_storage_account.state.name }
output "TFSTATE_AWS_BUCKET" { value = aws_s3_bucket.state.bucket }
