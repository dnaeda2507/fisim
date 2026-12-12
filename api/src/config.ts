import { DefaultAzureCredential } from "@azure/identity";
import { SecretClient } from "@azure/keyvault-secrets";

export interface Secrets {
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  lambdaApiKey: string;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  tenantId: process.env.ENTRA_TENANT_ID ?? "",
  apiClientId: process.env.ENTRA_API_CLIENT_ID ?? "",
  allowedOrigin: process.env.ALLOWED_ORIGIN ?? "http://localhost:5173",
  cosmosEndpoint: process.env.COSMOS_ENDPOINT ?? "",
  cosmosDatabase: process.env.COSMOS_DATABASE ?? "fisim",
  bucket: process.env.S3_BUCKET ?? "",
  awsRegion: process.env.AWS_REGION ?? "eu-central-1",
  keyVaultUrl: process.env.KEY_VAULT_URL ?? "",
};

/** Secrets come from Key Vault (managed identity). Env fallback is for local dev only. */
export async function loadSecrets(): Promise<Secrets> {
  if (!config.keyVaultUrl) {
    return {
      awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
      awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
      lambdaApiKey: process.env.LAMBDA_API_KEY ?? "",
    };
  }
  const client = new SecretClient(config.keyVaultUrl, new DefaultAzureCredential());
  const get = async (name: string) => {
    const s = await client.getSecret(name);
    if (!s.value) throw new Error(`Key Vault secret ${name} is empty`);
    return s.value;
  };
  const [awsAccessKeyId, awsSecretAccessKey, lambdaApiKey] = await Promise.all([
    get("aws-access-key-id"),
    get("aws-secret-access-key"),
    get("lambda-api-key"),
  ]);
  return { awsAccessKeyId, awsSecretAccessKey, lambdaApiKey };
}
