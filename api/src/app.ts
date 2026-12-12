import { randomUUID, timingSafeEqual } from "node:crypto";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { requireAuth } from "./auth.js";
import { config, type Secrets } from "./config.js";
import { transactions, type TransactionDoc } from "./db.js";
import { expenseByCategory, lastMonths, monthlyTotals } from "./summary.js";
import { isAllowedType, makeStorage } from "./storage.js";

const txInput = z.object({
  type: z.enum(["income", "expense"]),
  amount: z.number().positive().max(10_000_000),
  category: z.string().min(1).max(40),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(200).default(""),
});

const receiptInput = z.object({
  contentType: z.string().refine(isAllowedType, "Only JPEG, PNG or PDF"),
});

const processedInput = z.object({
  key: z.string().min(3),
  size: z.number().int().nonnegative(),
  contentType: z.string(),
  valid: z.boolean(),
});

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function createApp(secrets: Secrets) {
  const app = express();
  const storage = makeStorage(secrets);
  app.use(cors({ origin: config.allowedOrigin }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  // Called by the AWS Lambda after an S3 upload (authenticated with a shared key from the vaults).
  app.post("/internal/receipts/processed", async (req, res) => {
    const key = String(req.headers["x-api-key"] ?? "");
    if (!secrets.lambdaApiKey || !safeEqual(key, secrets.lambdaApiKey)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const parsed = processedInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Bad payload" });
    const { key: objectKey, size, contentType, valid } = parsed.data;
    const [userId, id] = objectKey.split("/"); // key = <userId>/<transactionId>/<file>
    const { resource } = await transactions().item(id, userId).read<TransactionDoc>();
    if (!resource) return res.status(404).json({ error: "Transaction not found" });
    resource.receiptStatus = valid ? "verified" : "rejected";
    resource.receiptSize = size;
    resource.receiptContentType = contentType;
    await transactions().item(id, userId).replace(resource);
    res.json({ ok: true });
  });

  app.use("/api", requireAuth);

  app.get("/api/transactions", async (req, res) => {
    const month = typeof req.query.month === "string" ? req.query.month : "";
    const q = {
      query:
        "SELECT * FROM c WHERE c.userId = @u" + (month ? " AND STARTSWITH(c.date, @m)" : "") + " ORDER BY c.date DESC",
      parameters: [{ name: "@u", value: req.userId! }, ...(month ? [{ name: "@m", value: month }] : [])],
    };
    const { resources } = await transactions().items.query<TransactionDoc>(q, { partitionKey: req.userId! }).fetchAll();
    res.json(resources);
  });

  app.post("/api/transactions", async (req, res) => {
    const parsed = txInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const doc: TransactionDoc = {
      id: randomUUID(),
      userId: req.userId!,
      ...parsed.data,
      createdAt: new Date().toISOString(),
    };
    await transactions().items.create(doc);
    res.status(201).json(doc);
  });

  app.delete("/api/transactions/:id", async (req, res) => {
    const item = transactions().item(req.params.id, req.userId!);
    const { resource } = await item.read<TransactionDoc>();
    if (!resource) return res.status(404).json({ error: "Not found" });
    if (resource.receiptKey) await storage.remove(resource.receiptKey);
    await item.delete();
    res.status(204).end();
  });

  app.post("/api/transactions/:id/receipt-url", async (req, res) => {
    const parsed = receiptInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Only JPEG, PNG or PDF" });
    const item = transactions().item(req.params.id, req.userId!);
    const { resource } = await item.read<TransactionDoc>();
    if (!resource) return res.status(404).json({ error: "Not found" });
    const ext = parsed.data.contentType === "application/pdf" ? "pdf" : parsed.data.contentType === "image/png" ? "png" : "jpg";
    const key = `${req.userId}/${resource.id}/receipt.${ext}`;
    resource.receiptKey = key;
    resource.receiptStatus = "pending";
    await item.replace(resource);
    res.json({ key, url: await storage.uploadUrl(key, parsed.data.contentType) });
  });

  app.get("/api/transactions/:id/receipt", async (req, res) => {
    const { resource } = await transactions().item(req.params.id, req.userId!).read<TransactionDoc>();
    if (!resource?.receiptKey) return res.status(404).json({ error: "No receipt" });
    res.json({ url: await storage.downloadUrl(resource.receiptKey) });
  });

  app.get("/api/summary", async (req, res) => {
    const months = lastMonths(6);
    const { resources } = await transactions()
      .items.query<TransactionDoc>(
        { query: "SELECT c.type, c.amount, c.category, c.date FROM c WHERE c.userId = @u AND c.date >= @from", parameters: [
          { name: "@u", value: req.userId! },
          { name: "@from", value: `${months[0]}-01` },
        ] },
        { partitionKey: req.userId! },
      )
      .fetchAll();
    const current = months[months.length - 1];
    res.json({
      months: monthlyTotals(resources, months),
      expenseByCategory: expenseByCategory(resources, current),
      currentMonth: current,
    });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Internal error" });
  });
  return app;
}
