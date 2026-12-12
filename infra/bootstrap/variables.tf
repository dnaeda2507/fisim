variable "subscription_id" { type = string }
variable "location" {
  type    = string
  default = "westeurope"
}
variable "aws_region" {
  type    = string
  default = "eu-central-1"
}
variable "github_repo" {
  type        = string
  description = "owner/repo, e.g. edada/fisim"
}
variable "azure_state_storage_name" {
  type        = string
  description = "Globally unique, 3-24 lowercase letters/digits"
}
variable "aws_state_bucket" {
  type        = string
  description = "Globally unique S3 bucket name"
}
