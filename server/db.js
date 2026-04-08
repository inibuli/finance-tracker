import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.resolve(rootDir, "data");

const seedCategories = [
  { id: "cat-food", name: "Makanan", type: "expense" },
  { id: "cat-transport", name: "Transport", type: "expense" },
  { id: "cat-bills", name: "Tagihan", type: "expense" },
  { id: "cat-salary", name: "Gaji", type: "income" },
  { id: "cat-freelance", name: "Freelance", type: "income" },
];

const seedTransactions = [
  {
    id: "trx-1",
    amount: 8500000,
    type: "income",
    categoryId: "cat-salary",
    transactionDate: "2026-04-01",
    note: "Gaji bulanan",
    source: "manual",
  },
  {
    id: "trx-2",
    amount: 320000,
    type: "expense",
    categoryId: "cat-food",
    transactionDate: "2026-04-02",
    note: "Belanja mingguan",
    source: "manual",
  },
  {
    id: "trx-3",
    amount: 120000,
    type: "expense",
    categoryId: "cat-transport",
    transactionDate: "2026-04-03",
    note: "Ojek kantor",
    source: "telegram",
  },
  {
    id: "trx-4",
    amount: 2400000,
    type: "income",
    categoryId: "cat-freelance",
    transactionDate: "2026-03-22",
    note: "Project landing page",
    source: "manual",
  },
  {
    id: "trx-5",
    amount: 180000,
    type: "expense",
    categoryId: "cat-bills",
    transactionDate: "2026-04-05",
    note: "Internet rumah",
    source: "ocr",
  },
  {
    id: "trx-6",
    amount: 95000,
    type: "expense",
    categoryId: "cat-food",
    transactionDate: "2026-03-28",
    note: "Makan malam klien",
    source: "telegram",
  },
];

const seedTelegramMessages = [
  { id: "msg-1", text: "makan 25000", status: "Tersimpan sebagai Makanan", time: "08:12", createdAt: "2026-04-08T08:12:00.000Z" },
  { id: "msg-2", text: "gaji 5000000", status: "Tersimpan sebagai Gaji", time: "09:04", createdAt: "2026-04-08T09:04:00.000Z" },
  { id: "msg-3", text: "parkir 5000", status: "Butuh kategori baru", time: "11:41", createdAt: "2026-04-08T11:41:00.000Z" },
];

function ensureDatabasePath() {
  fs.mkdirSync(dataDir, { recursive: true });
  return process.env.DATABASE_PATH || path.resolve(dataDir, "finance-tracker.db");
}

function createDatabaseConnection(filename = ensureDatabasePath()) {
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      amount INTEGER NOT NULL CHECK(amount >= 0),
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      transaction_date TEXT NOT NULL,
      note TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('manual', 'telegram', 'ocr')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      image_name TEXT NOT NULL,
      merchant TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      total_amount INTEGER NOT NULL,
      transaction_date TEXT NOT NULL,
      category_name TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS telegram_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      connected INTEGER NOT NULL DEFAULT 1,
      daily_digest INTEGER NOT NULL DEFAULT 1,
      monthly_summary INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS telegram_messages (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      status TEXT NOT NULL,
      time TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function seed(db) {
  const categoryCount = db.prepare("SELECT COUNT(*) AS count FROM categories").get().count;
  if (!categoryCount) {
    const insertCategory = db.prepare("INSERT INTO categories (id, name, type) VALUES (@id, @name, @type)");
    const insertTransaction = db.prepare(`
      INSERT INTO transactions (id, amount, type, category_id, transaction_date, note, source)
      VALUES (@id, @amount, @type, @categoryId, @transactionDate, @note, @source)
    `);
    const insertMessage = db.prepare(`
      INSERT INTO telegram_messages (id, text, status, time, created_at)
      VALUES (@id, @text, @status, @time, @createdAt)
    `);

    const bootstrap = db.transaction(() => {
      seedCategories.forEach((category) => insertCategory.run(category));
      seedTransactions.forEach((transaction) => insertTransaction.run(transaction));
      seedTelegramMessages.forEach((message) => insertMessage.run(message));
      db.prepare(`
        INSERT INTO telegram_settings (id, connected, daily_digest, monthly_summary, updated_at)
        VALUES (1, 1, 1, 1, @updatedAt)
      `).run({ updatedAt: new Date().toISOString() });
    });

    bootstrap();
  }
}

function mapTransaction(row) {
  return {
    id: row.id,
    amount: row.amount,
    type: row.type,
    categoryId: row.categoryId,
    category: row.categoryName ?? "Tanpa kategori",
    date: row.transactionDate,
    note: row.note,
    source: row.source,
    createdAt: row.createdAt,
  };
}

function getCategoryByName(db, name) {
  return db.prepare("SELECT id, name, type FROM categories WHERE lower(name) = lower(?)").get(name);
}

export function createRepository(filename) {
  const db = createDatabaseConnection(filename);
  migrate(db);
  seed(db);

  const selectTransactionsSql = `
    SELECT
      transactions.id AS id,
      transactions.amount AS amount,
      transactions.type AS type,
      transactions.category_id AS categoryId,
      transactions.transaction_date AS transactionDate,
      transactions.note AS note,
      transactions.source AS source,
      transactions.created_at AS createdAt,
      categories.name AS categoryName
    FROM transactions
    LEFT JOIN categories ON categories.id = transactions.category_id
  `;

  return {
    close() {
      db.close();
    },

    listCategories() {
      return db.prepare("SELECT id, name, type, created_at AS createdAt FROM categories ORDER BY type, name").all();
    },

    createCategory({ name, type }) {
      const id = randomUUID();
      db.prepare("INSERT INTO categories (id, name, type) VALUES (?, ?, ?)").run(id, name.trim(), type);
      return db.prepare("SELECT id, name, type, created_at AS createdAt FROM categories WHERE id = ?").get(id);
    },

    updateCategory(id, { name, type }) {
      db.prepare("UPDATE categories SET name = ?, type = ? WHERE id = ?").run(name.trim(), type, id);
      return db.prepare("SELECT id, name, type, created_at AS createdAt FROM categories WHERE id = ?").get(id);
    },

    deleteCategory(id) {
      db.prepare("DELETE FROM categories WHERE id = ?").run(id);
    },

    listTransactions() {
      return db.prepare(`${selectTransactionsSql} ORDER BY transactions.transaction_date DESC, transactions.created_at DESC`).all().map(mapTransaction);
    },

    createTransaction({ amount, type, category, date, note, source }) {
      const categoryRow = category ? getCategoryByName(db, category) : null;
      const id = randomUUID();
      db.prepare(`
        INSERT INTO transactions (id, amount, type, category_id, transaction_date, note, source)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, amount, type, categoryRow?.id ?? null, date, note, source);

      return mapTransaction(
        db.prepare(`${selectTransactionsSql} WHERE transactions.id = ?`).get(id),
      );
    },

    updateTransaction(id, { amount, type, category, date, note, source }) {
      const categoryRow = category ? getCategoryByName(db, category) : null;
      db.prepare(`
        UPDATE transactions
        SET amount = ?, type = ?, category_id = ?, transaction_date = ?, note = ?, source = ?
        WHERE id = ?
      `).run(amount, type, categoryRow?.id ?? null, date, note, source, id);

      return mapTransaction(
        db.prepare(`${selectTransactionsSql} WHERE transactions.id = ?`).get(id),
      );
    },

    deleteTransaction(id) {
      db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
    },

    getTelegramState() {
      const settings = db.prepare(`
        SELECT connected, daily_digest AS dailyDigest, monthly_summary AS monthlySummary, updated_at AS updatedAt
        FROM telegram_settings
        WHERE id = 1
      `).get();

      const messages = db.prepare(`
        SELECT id, text, status, time, created_at AS createdAt
        FROM telegram_messages
        ORDER BY created_at DESC
        LIMIT 8
      `).all();

      return {
        connected: Boolean(settings.connected),
        dailyDigest: Boolean(settings.dailyDigest),
        monthlySummary: Boolean(settings.monthlySummary),
        updatedAt: settings.updatedAt,
        messages,
      };
    },

    updateTelegramState({ connected, dailyDigest, monthlySummary }) {
      db.prepare(`
        UPDATE telegram_settings
        SET connected = ?, daily_digest = ?, monthly_summary = ?, updated_at = ?
        WHERE id = 1
      `).run(Number(Boolean(connected)), Number(Boolean(dailyDigest)), Number(Boolean(monthlySummary)), new Date().toISOString());

      return this.getTelegramState();
    },

    createReceiptDraft({ imageName, merchant, extractedText, totalAmount, transactionDate, categoryName, note }) {
      const id = randomUUID();
      db.prepare(`
        INSERT INTO receipts (id, image_name, merchant, extracted_text, total_amount, transaction_date, category_name, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, imageName, merchant, extractedText, totalAmount, transactionDate, categoryName, note);

      return {
        id,
        merchant,
        total: totalAmount,
        category: categoryName,
        date: transactionDate,
        note,
        extractedText,
      };
    },

    getBootstrap() {
      return {
        categories: this.listCategories(),
        transactions: this.listTransactions(),
        telegram: this.getTelegramState(),
      };
    },
  };
}

export function createTestRepository(filename = ":memory:") {
  return createRepository(filename);
}
