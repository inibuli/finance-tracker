import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import multer from "multer";
import { z } from "zod";
import { createRepository } from "./db.js";
import { createTelegramService } from "./telegram.js";

const upload = multer({ storage: multer.memoryStorage() });

const transactionSchema = z.object({
  amount: z.coerce.number().int().nonnegative(),
  type: z.enum(["income", "expense"]),
  category: z.string().trim().min(1).nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().min(1),
  source: z.enum(["manual", "telegram", "ocr"]),
});

const categorySchema = z.object({
  name: z.string().trim().min(1),
  type: z.enum(["income", "expense"]),
});

const telegramSchema = z.object({
  connected: z.boolean().optional(),
  dailyDigest: z.boolean().optional(),
  monthlySummary: z.boolean().optional(),
});

function parseReceiptFilename(filename, categories) {
  const normalized = filename.toLowerCase();
  const amountMatch = normalized.match(/(\d{4,9})/);
  const detectedAmount = amountMatch ? Number(amountMatch[1]) : 87000;
  const expenseCategories = categories.filter((category) => category.type === "expense");

  const matchedCategory =
    expenseCategories.find((category) => normalized.includes(category.name.toLowerCase()))?.name ??
    (normalized.includes("parkir") ? "Transport" : "Makanan");

  const merchant = filename
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\d+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || "Merchant Scan";

  return {
    merchant,
    totalAmount: detectedAmount,
    categoryName: matchedCategory,
    note: `Hasil scan ${filename}`,
    extractedText: `Parsed from ${filename}`,
  };
}

function asyncHandler(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

export function createApp(options = {}) {
  const repository = options.repository ?? createRepository(options.databasePath);
  const telegramService = options.telegramService ?? createTelegramService({
    repository,
    fetchImpl: options.fetchImpl,
  });
  const app = express();
  const distDir = options.distDir ?? path.resolve(process.cwd(), "dist");
  const serveStatic = options.serveStatic !== false;

  void telegramService.ensureReady();

  app.use(cors());
  app.use(express.json());

  app.use("/api", (req, res, next) => {
    if (req.path === "/health" || req.path === "/telegram/webhook") {
      return next();
    }

    const clientKey = String(req.header("x-client-key") || "").trim();
    if (!clientKey) {
      res.status(400).json({ message: "Client key wajib dikirim." });
      return;
    }

    req.clientKey = clientKey;
    next();
  });

  async function buildTelegramResponse(clientKey) {
    const telegram = await repository.getTelegramState(clientKey);
    return {
      ...telegram,
      ...telegramService.getRuntimeState(),
    };
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get("/api/bootstrap", asyncHandler(async (req, res) => {
    const bootstrap = await repository.getBootstrap(req.clientKey);
    res.json({
      ...bootstrap,
      telegram: {
        ...bootstrap.telegram,
        ...telegramService.getRuntimeState(),
      },
    });
  }));

  app.get("/api/categories", asyncHandler(async (req, res) => {
    res.json({ categories: await repository.listCategories(req.clientKey) });
  }));

  app.post("/api/categories", asyncHandler(async (req, res) => {
    const payload = categorySchema.parse(req.body);
    const category = await repository.createCategory(req.clientKey, payload);
    res.status(201).json({ category });
  }));

  app.put("/api/categories/:id", asyncHandler(async (req, res) => {
    const payload = categorySchema.parse(req.body);
    const category = await repository.updateCategory(req.clientKey, req.params.id, payload);
    res.json({ category });
  }));

  app.delete("/api/categories/:id", asyncHandler(async (req, res) => {
    await repository.deleteCategory(req.clientKey, req.params.id);
    res.status(204).send();
  }));

  app.get("/api/transactions", asyncHandler(async (req, res) => {
    res.json({ transactions: await repository.listTransactions(req.clientKey) });
  }));

  app.post("/api/transactions", asyncHandler(async (req, res) => {
    const payload = transactionSchema.parse(req.body);
    const transaction = await repository.createTransaction(req.clientKey, payload);
    res.status(201).json({ transaction });
  }));

  app.put("/api/transactions/:id", asyncHandler(async (req, res) => {
    const payload = transactionSchema.parse(req.body);
    const transaction = await repository.updateTransaction(req.clientKey, req.params.id, payload);
    res.json({ transaction });
  }));

  app.delete("/api/transactions/:id", asyncHandler(async (req, res) => {
    await repository.deleteTransaction(req.clientKey, req.params.id);
    res.status(204).send();
  }));

  app.get("/api/telegram", asyncHandler(async (req, res) => {
    res.json({ telegram: await buildTelegramResponse(req.clientKey) });
  }));

  app.patch("/api/telegram", asyncHandler(async (req, res) => {
    const payload = telegramSchema.parse(req.body);
    await repository.updateTelegramState(req.clientKey, payload);
    res.json({ telegram: await buildTelegramResponse(req.clientKey) });
  }));

  app.post("/api/telegram/link-code", asyncHandler(async (req, res) => {
    await repository.regenerateLinkCode(req.clientKey);
    res.json({ telegram: await buildTelegramResponse(req.clientKey) });
  }));

  app.delete("/api/telegram/connection", asyncHandler(async (req, res) => {
    await repository.disconnectTelegram(req.clientKey);
    res.json({ telegram: await buildTelegramResponse(req.clientKey) });
  }));

  app.post("/api/telegram/webhook", asyncHandler(async (req, res) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const receivedSecret = req.header("x-telegram-bot-api-secret-token");
    if (expectedSecret && receivedSecret !== expectedSecret) {
      res.status(401).json({ message: "Webhook Telegram tidak valid." });
      return;
    }

    await telegramService.handleUpdate(req.body);
    res.json({ ok: true });
  }));

  app.post("/api/ocr/extract", upload.single("receipt"), asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "Receipt image is required." });
      return;
    }

    const categories = await repository.listCategories(req.clientKey);
    const parsed = parseReceiptFilename(req.file.originalname, categories);
    const draft = await repository.createReceiptDraft(req.clientKey, {
      imageName: req.file.originalname,
      transactionDate: new Date().toISOString().slice(0, 10),
      ...parsed,
    });

    res.status(201).json({ draft });
  }));

  if (serveStatic && fs.existsSync(distDir)) {
    app.use(express.static(distDir));

    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        message: "Validation failed.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    if (error?.code === "SQLITE_CONSTRAINT_UNIQUE" || error?.code === "23505") {
      res.status(409).json({ message: "Data sudah ada." });
      return;
    }

    console.error(error);
    res.status(500).json({ message: "Internal server error." });
  });

  return { app, repository, telegramService };
}
