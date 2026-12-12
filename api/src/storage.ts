import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config, type Secrets } from "./config.js";

const ALLOWED = ["image/jpeg", "image/png", "application/pdf"];
export const isAllowedType = (t: string) => ALLOWED.includes(t);

export function makeStorage(secrets: Secrets) {
  const s3 = new S3Client({
    region: config.awsRegion,
    credentials: {
      accessKeyId: secrets.awsAccessKeyId,
      secretAccessKey: secrets.awsSecretAccessKey,
    },
  });
  return {
    uploadUrl: (key: string, contentType: string) =>
      getSignedUrl(s3, new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: contentType }), {
        expiresIn: 300,
      }),
    downloadUrl: (key: string) =>
      getSignedUrl(s3, new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn: 300 }),
    remove: (key: string) => s3.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key })),
  };
}
