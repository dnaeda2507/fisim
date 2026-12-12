import { GetObjectCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { S3Event } from "aws-lambda";
import { MAX_SIZE, matchesMagicBytes } from "./validate.js";

const s3 = new S3Client({});
const secrets = new SecretsManagerClient({});
let cachedKey: string | undefined;

async function apiKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ID! }));
  cachedKey = out.SecretString ?? "";
  return cachedKey;
}

/** Triggered by S3 ObjectCreated: validates the receipt and reports to the Azure API. */
export async function handler(event: S3Event): Promise<void> {
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));

    const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    const size = head.ContentLength ?? 0;
    const contentType = head.ContentType ?? "application/octet-stream";

    const first = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-7" }));
    const bytes = (await first.Body?.transformToByteArray()) ?? new Uint8Array();

    const valid = size > 0 && size <= MAX_SIZE && matchesMagicBytes(bytes, contentType);

    const res = await fetch(`${process.env.API_URL}/internal/receipts/processed`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": await apiKey() },
      body: JSON.stringify({ key, size, contentType, valid }),
    });
    if (!res.ok) throw new Error(`API answered ${res.status} for ${key}`); // Lambda retries on failure
    console.log(JSON.stringify({ key, size, contentType, valid }));
  }
}
