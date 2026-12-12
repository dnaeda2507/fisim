variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "name" {
  type    = string
  default = "fisim"
}
variable "api_app_name" {
  type        = string
  description = "Globally unique Azure App Service name; the Lambda calls https://<name>.azurewebsites.net"
}
variable "allowed_origins" {
  type        = list(string)
  default     = ["*"]
  description = "Browser origins allowed to PUT/GET receipts (tighten to the Static Web App URL after first deploy)"
}
variable "budget_email" { type = string }
