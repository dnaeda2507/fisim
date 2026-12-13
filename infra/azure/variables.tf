variable "subscription_id" { type = string }
variable "name" {
  type    = string
  default = "fisim"
}
variable "location" {
  type    = string
  default = "westeurope"
}
variable "compute_location" {
  type        = string
  default     = "swedencentral"
  description = "Region for Cosmos DB and App Service (West Europe had no capacity/quota for this subscription)"
}
variable "swa_location" {
  type        = string
  default     = "westeurope"
  description = "Static Web Apps are only available in a few regions"
}
variable "api_app_name" {
  type        = string
  description = "Globally unique App Service name (also used by the AWS stack)"
}
variable "api_client_id" {
  type        = string
  description = "Client ID of the Entra app registration that represents the API (created by hand, see README)"
}
variable "aws_region" {
  type    = string
  default = "eu-north-1"
}
variable "aws_state_bucket" { type = string }
variable "budget_email" { type = string }
variable "budget_start_date" {
  type        = string
  default     = "2026-12-01T00:00:00Z"
  description = "Must be the first day of a month"
}
