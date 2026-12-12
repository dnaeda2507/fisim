output "bucket" { value = aws_s3_bucket.receipts.bucket }
output "region" { value = var.region }
output "lambda_name" { value = aws_lambda_function.receipt.function_name }

# Consumed by the Azure stack through terraform_remote_state and stored in Key Vault.
output "api_access_key_id" {
  value     = aws_iam_access_key.api.id
  sensitive = true
}
output "api_secret_access_key" {
  value     = aws_iam_access_key.api.secret
  sensitive = true
}
output "lambda_api_key" {
  value     = random_password.lambda_api_key.result
  sensitive = true
}
