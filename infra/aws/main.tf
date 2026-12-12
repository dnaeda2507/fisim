terraform {
  required_version = ">= 1.10"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 5.81" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    archive = { source = "hashicorp/archive", version = "~> 2.7" }
  }
  backend "s3" {} # configured with -backend-config (see backend.hcl.example)
}

provider "aws" {
  region = var.region
  default_tags { tags = { project = "fisim" } }
}

data "aws_caller_identity" "current" {}

# ---------- Secret shared between the Lambda and the Azure API ----------
resource "random_password" "lambda_api_key" {
  length  = 40
  special = false
}

resource "aws_secretsmanager_secret" "lambda_api_key" {
  name                    = "${var.name}/lambda-api-key"
  recovery_window_in_days = 0 # lets `terraform destroy` remove it immediately
}
resource "aws_secretsmanager_secret_version" "lambda_api_key" {
  secret_id     = aws_secretsmanager_secret.lambda_api_key.id
  secret_string = random_password.lambda_api_key.result
}

# ---------- Private receipts bucket ----------
resource "aws_s3_bucket" "receipts" {
  bucket        = "${var.name}-receipts-${data.aws_caller_identity.current.account_id}"
  force_destroy = true
}
resource "aws_s3_bucket_public_access_block" "receipts" {
  bucket                  = aws_s3_bucket.receipts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_server_side_encryption_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_s3_bucket_cors_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  cors_rule {
    allowed_methods = ["PUT", "GET"]
    allowed_origins = var.allowed_origins
    allowed_headers = ["*"]
    max_age_seconds = 3000
  }
}
resource "aws_s3_bucket_lifecycle_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

# ---------- Lambda triggered by S3 uploads ----------
data "archive_file" "lambda" {
  type        = "zip"
  source_file = "${path.module}/../../lambda/dist/index.mjs"
  output_path = "${path.module}/build/lambda.zip"
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}
resource "aws_iam_role" "lambda" {
  name               = "${var.name}-receipt-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}
data "aws_iam_policy_document" "lambda_perms" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.receipts.arn}/*"]
  }
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.lambda_api_key.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.lambda.arn}:*"]
  }
}
resource "aws_iam_role_policy" "lambda" {
  name   = "receipt-lambda"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda_perms.json
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.name}-receipt-processor"
  retention_in_days = 14
}

resource "aws_lambda_function" "receipt" {
  function_name    = "${var.name}-receipt-processor"
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs20.x"
  handler          = "index.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  timeout          = 15
  memory_size      = 128
  environment {
    variables = {
      API_URL   = "https://${var.api_app_name}.azurewebsites.net"
      SECRET_ID = aws_secretsmanager_secret.lambda_api_key.name
    }
  }
  depends_on = [aws_cloudwatch_log_group.lambda]
}

resource "aws_lambda_permission" "s3" {
  statement_id   = "AllowS3Invoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.receipt.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.receipts.arn
  source_account = data.aws_caller_identity.current.account_id
}
resource "aws_s3_bucket_notification" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.receipt.arn
    events              = ["s3:ObjectCreated:*"]
  }
  depends_on = [aws_lambda_permission.s3]
}

# ---------- Least-privilege identity the Azure API uses to presign S3 URLs ----------
resource "aws_iam_user" "api" {
  name = "${var.name}-api-presign"
}
data "aws_iam_policy_document" "api" {
  statement {
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.receipts.arn}/*"]
  }
}
resource "aws_iam_user_policy" "api" {
  name   = "presign-receipts"
  user   = aws_iam_user.api.name
  policy = data.aws_iam_policy_document.api.json
}
resource "aws_iam_access_key" "api" {
  user = aws_iam_user.api.name
}

# ---------- Cost guard ----------
resource "aws_budgets_budget" "monthly" {
  name         = "${var.name}-monthly"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }
}
