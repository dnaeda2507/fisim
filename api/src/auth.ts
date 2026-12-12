import { createRemoteJWKSet, jwtVerify } from "jose";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";

declare module "express-serve-static-core" {
  interface Request {
    userId?: string;
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Validates an Entra ID access token (signature, issuer, audience, expiry). */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Missing bearer token" });
  try {
    jwks ??= createRemoteJWKSet(
      new URL(`https://login.microsoftonline.com/${config.tenantId}/discovery/v2.0/keys`),
    );
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://login.microsoftonline.com/${config.tenantId}/v2.0`,
      audience: [config.apiClientId, `api://${config.apiClientId}`],
    });
    const userId = (payload.oid ?? payload.sub) as string | undefined;
    if (!userId) return res.status(401).json({ error: "Token has no user id" });
    req.userId = userId;
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}
