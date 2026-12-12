output "api_url" { value = "https://${azurerm_linux_web_app.api.default_hostname}" }
output "api_app_name" { value = azurerm_linux_web_app.api.name }
output "web_url" { value = "https://${azurerm_static_web_app.web.default_host_name}" }
output "web_app_name" { value = azurerm_static_web_app.web.name }
output "resource_group" { value = azurerm_resource_group.main.name }
output "key_vault" { value = azurerm_key_vault.main.name }
