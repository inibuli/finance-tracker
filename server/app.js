import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import multer from "multer";
import { z } from "zod";
import { createRepository } from "./db.js";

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
  connected: z.boolean(),
  dailyDigest: z.boolean(),
  monthlySummary: z.boolean(),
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

function withErrorBoundary(handler) {
  return (req, res, next) => {
    try {
      handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

export function createApp(options = {}) {
  const repository = options.repository ?? createRepository(options.databasePath);
  const app = express();
  const distDir = options.distDir ?? path.resolve(process.cwd(), "dist");

  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get("/api/bootstrap", (_req, res) => {
    res.json(repository.getBootstrap());
  });

  app.get("/api/categories", (_req, res) => {
    res.json({ categories: repository.listCategories() });
  });

  app.post("/api/categories", withErrorBoundary((req, res) => {
    const payload = categorySchema.parse(req.body);
    const category = repository.createCategory(payload);
    res.status(201).json({ category });
  }));

  app.put("/api/categories/:id", withErrorBoundary((req, res) => {
    const payload = categorySchema.parse(req.body);
    const category = repository.updateCategory(req.params.id, payload);
    res.json({ category });
  }));

  app.delete("/api/categories/:id", (req, res) => {
    repository.deleteCategory(req.params.id);
    res.status(204).send();
  });

  app.get("/api/transactions", (_req, res) => {
    res.json({ transactions: repository.listTransactions() });
  });

  app.post("/api/transactions", withErrorBoundary((req, res) => {
    const payload = transactionSchema.parse(req.body);
    const transaction = repository.createTransaction(payload);
    res.status(201).json({ transaction });
  }));

  app.put("/api/transactions/:id", withErrorBoundary((req, res) => {
    const payload = transactionSchema.parse(req.body);
    const transaction = repository.updateTransaction(req.params.id, payload);
    res.json({ transaction });
  }));

  app.delete("/api/transactions/:id", (req, res) => {
    repository.deleteTransaction(req.params.id);
    res.status(204).send();
  });

  app.get("/api/telegram", (_req, res) => {
    res.json({ telegram: repository.getTelegramState() });
  });

  app.patch("/api/telegram", withErrorBoundary((req, res) => {
    const payload = telegramSchema.parse(req.body);
    const telegram = repository.updateTelegramState(payload);
    res.json({ telegram });
  }));

  app.post("/api/ocr/extract", upload.single("receipt"), withErrorBoundary((req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "Receipt image is required." });
      return;
    }

    const categories = repository.listCategories();
    const parsed = parseReceiptFilename(req.file.originalname, categories);
    const draft = repository.createReceiptDraft({
      imageName: req.file.originalname,
      transactionDate: new Date().toISOString().slice(0, 10),
      ...parsed,
    });

    res.status(201).json({ draft });
  }));

  if (fs.existsSync(distDir)) {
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

    if (error?.code === "SQLITE_CONSTRAINT_UNIQUE") {
      res.status(409).json({ message: "Data sudah ada." });
      return;
    }

    console.error(error);
    res.status(500).json({ message: "Internal server error." });
  });

  return { app, repository };
}
