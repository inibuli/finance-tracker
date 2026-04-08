import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import postgres from "postgres";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.resolve(rootDir, "data");

const starterCategories = [
  { name: "Makanan", type: "expense" },
  { name: "Transport", type: "expense" },
  { name: "Tagihan", type: "expense" },
  { name: "Gaji", type: "income" },
  { name: "Freelance", type: "income" },
];

function ensureDatabasePath() {
  if (process.env.DATABASE_PATH) {
    const customDir = path.dirname(process.env.DATABASE_PATH);
    fs.mkdirSync(customDir, { recursive: true });
    return process.env.DATABASE_PATH;
  }

  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const tempDir = process.env.TMPDIR || process.env.TEMP || "/tmp";
    fs.mkdirSync(tempDir, { recursive: true });
    return path.resolve(tempDir, "finance-tracker.db");
  }

  fs.mkdirSync(dataDir, { recursive: true });
  return path.resolve(dataDir, "finance-tracker.db");
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeLinkCode(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

function generateLinkCode() {
  return `FT-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function mapTransaction(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    type: row.type,
    categoryId: row.categoryId ?? null,
    category: row.categoryName ?? "Tanpa kategori",
    date: row.transactionDate,
    note: row.note,
    source: row.source,
    createdAt: row.createdAt,
  };
}

function mapTelegramMessage(row) {
  return {
    id: row.id,
    text: row.text,
    status: row.status,
    time: row.time,
    createdAt: row.createdAt,
    direction: row.direction,
  };
}

function mapWorkspace(row) {
  if (!row) {
    return null;
  }

  return {
    clientKey: row.clientKey,
    linkCode: row.linkCode,
    telegramChatId: row.telegramChatId ?? null,
    telegramUsername: row.telegramUsername ?? null,
    telegramDisplayName: row.telegramDisplayName ?? null,
    linkedAt: row.linkedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function buildTelegramState(workspace, settings, messages) {
  const linkedChat = workspace.telegramUsername
    ? `@${workspace.telegramUsername}`
    : workspace.telegramDisplayName;

  return {
    connected: Boolean(workspace.telegramChatId),
    dailyDigest: Boolean(settings?.dailyDigest),
    monthlySummary: Boolean(settings?.monthlySummary),
    updatedAt: settings?.updatedAt ?? workspace.updatedAt,
    linkCode: workspace.linkCode,
    linkedChat: linkedChat ?? null,
    linkedAt: workspace.linkedAt,
    messages,
  };
}

function createSqliteRepository(filename = ensureDatabasePath()) {
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  function hasColumn(tableName, columnName) {
    const table = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table' AND name = ?
    `).get(tableName);

    if (!table) {
      return false;
    }

    return db.prepare(`PRAGMA table_info(${tableName})`).all().some((column) => column.name === columnName);
  }

  const needsLegacyReset =
    (!hasColumn("workspaces", "client_key") && db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table' AND name = 'telegram_settings'
    `).get()) ||
    !hasColumn("categories", "workspace_id") ||
    !hasColumn("transactions", "workspace_id") ||
    !hasColumn("receipts", "workspace_id") ||
    !hasColumn("telegram_settings", "workspace_id") ||
    !hasColumn("telegram_messages", "workspace_id");

  if (needsLegacyReset) {
    db.exec(`
      DROP TABLE IF EXISTS telegram_messages;
      DROP TABLE IF EXISTS telegram_settings;
      DROP TABLE IF EXISTS receipts;
      DROP TABLE IF EXISTS transactions;
      DROP TABLE IF EXISTS categories;
      DROP TABLE IF EXISTS workspaces;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (
      client_key TEXT PRIMARY KEY,
      link_code TEXT NOT NULL UNIQUE,
      telegram_chat_id TEXT UNIQUE,
      telegram_username TEXT,
      telegram_display_name TEXT,
      linked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE,
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      created_at TEXT NOT NULL,
      UNIQUE(workspace_id, name)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      amount INTEGER NOT NULL CHECK(amount >= 0),
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      transaction_date TEXT NOT NULL,
      note TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('manual', 'telegram', 'ocr')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      image_name TEXT NOT NULL,
      merchant TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      total_amount INTEGER NOT NULL,
      transaction_date TEXT NOT NULL,
      category_name TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_settings (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces(client_key) ON DELETE CASCADE,
      connected INTEGER NOT NULL DEFAULT 0,
      daily_digest INTEGER NOT NULL DEFAULT 1,
      monthly_summary INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_messages (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      text TEXT NOT NULL,
      status TEXT NOT NULL,
      time TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'inbound',
      created_at TEXT NOT NULL
    );
  `);

  const selectWorkspaceStatement = db.prepare(`
    SELECT
      client_key AS clientKey,
      link_code AS linkCode,
      telegram_chat_id AS telegramChatId,
      telegram_username AS telegramUsername,
      telegram_display_name AS telegramDisplayName,
      linked_at AS linkedAt,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workspaces
    WHERE client_key = ?
  `);

  const selectWorkspaceByCodeStatement = db.prepare(`
    SELECT
      client_key AS clientKey,
      link_code AS linkCode,
      telegram_chat_id AS telegramChatId,
      telegram_username AS telegramUsername,
      telegram_display_name AS telegramDisplayName,
      linked_at AS linkedAt,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workspaces
    WHERE link_code = ?
  `);

  const selectWorkspaceByChatStatement = db.prepare(`
    SELECT
      client_key AS clientKey,
      link_code AS linkCode,
      telegram_chat_id AS telegramChatId,
      telegram_username AS telegramUsername,
      telegram_display_name AS telegramDisplayName,
      linked_at AS linkedAt,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workspaces
    WHERE telegram_chat_id = ?
  `);

  const selectCategoryByNameStatement = db.prepare(`
    SELECT id, name, type, created_at AS createdAt
    FROM categories
    WHERE workspace_id = ? AND lower(name) = lower(?)
  `);

  const selectTelegramSettingsStatement = db.prepare(`
    SELECT
      connected,
      daily_digest AS dailyDigest,
      monthly_summary AS monthlySummary,
      updated_at AS updatedAt
    FROM telegram_settings
    WHERE workspace_id = ?
  `);

  const selectMessagesStatement = db.prepare(`
    SELECT
      id,
      text,
      status,
      time,
      direction,
      created_at AS createdAt
    FROM telegram_messages
    WHERE workspace_id = ?
    ORDER BY created_at DESC
    LIMIT 8
  `);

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

  function ensureWorkspace(clientKey) {
    const existing = mapWorkspace(selectWorkspaceStatement.get(clientKey));
    if (existing) {
      return existing;
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const timestamp = nowIso();
      const linkCode = generateLinkCode();

      try {
        const createWorkspace = db.transaction(() => {
          db.prepare(`
            INSERT INTO workspaces (
              client_key,
              link_code,
              created_at,
              updated_at
            ) VALUES (?, ?, ?, ?)
          `).run(clientKey, linkCode, timestamp, timestamp);

          db.prepare(`
            INSERT INTO telegram_settings (
              workspace_id,
              connected,
              daily_digest,
              monthly_summary,
              updated_at
            ) VALUES (?, 0, 1, 1, ?)
          `).run(clientKey, timestamp);

          const insertCategory = db.prepare(`
            INSERT INTO categories (id, workspace_id, name, type, created_at)
            VALUES (?, ?, ?, ?, ?)
          `);

          starterCategories.forEach((category) => {
            insertCategory.run(randomUUID(), clientKey, category.name, category.type, timestamp);
          });
        });

        createWorkspace();
        return mapWorkspace(selectWorkspaceStatement.get(clientKey));
      } catch (error) {
        if (error?.code === "SQLITE_CONSTRAINT_UNIQUE") {
          const current = mapWorkspace(selectWorkspaceStatement.get(clientKey));
          if (current) {
            return current;
          }
          continue;
        }

        throw error;
      }
    }

    throw new Error("Workspace tidak dapat dibuat.");
  }

  function resolveCategory(workspaceId, name, type) {
    if (!name) {
      return null;
    }

    const trimmedName = name.trim();
    const existing = selectCategoryByNameStatement.get(workspaceId, trimmedName);
    if (existing) {
      return existing;
    }

    const id = randomUUID();
    const timestamp = nowIso();
    db.prepare(`
      INSERT INTO categories (id, workspace_id, name, type, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, workspaceId, trimmedName, type, timestamp);

    return selectCategoryByNameStatement.get(workspaceId, trimmedName);
  }

  function getTelegramState(workspaceId) {
    const workspace = ensureWorkspace(workspaceId);
    const settings = selectTelegramSettingsStatement.get(workspaceId);
    const messages = selectMessagesStatement.all(workspaceId).map(mapTelegramMessage);
    return buildTelegramState(workspace, settings, messages);
  }

  return {
    async close() {
      db.close();
    },

    async listCategories(clientKey) {
      ensureWorkspace(clientKey);
      return db.prepare(`
        SELECT id, name, type, created_at AS createdAt
        FROM categories
        WHERE workspace_id = ?
        ORDER BY type, name
      `).all(clientKey);
    },

    async createCategory(clientKey, { name, type }) {
      ensureWorkspace(clientKey);
      const id = randomUUID();
      const timestamp = nowIso();
      db.prepare(`
        INSERT INTO categories (id, workspace_id, name, type, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, clientKey, name.trim(), type, timestamp);

      return db.prepare(`
        SELECT id, name, type, created_at AS createdAt
        FROM categories
        WHERE id = ? AND workspace_id = ?
      `).get(id, clientKey);
    },

    async updateCategory(clientKey, id, { name, type }) {
      ensureWorkspace(clientKey);
      db.prepare(`
        UPDATE categories
        SET name = ?, type = ?
        WHERE id = ? AND workspace_id = ?
      `).run(name.trim(), type, id, clientKey);

      return db.prepare(`
        SELECT id, name, type, created_at AS createdAt
        FROM categories
        WHERE id = ? AND workspace_id = ?
      `).get(id, clientKey);
    },

    async deleteCategory(clientKey, id) {
      ensureWorkspace(clientKey);
      db.prepare("DELETE FROM categories WHERE id = ? AND workspace_id = ?").run(id, clientKey);
    },

    async listTransactions(clientKey) {
      ensureWorkspace(clientKey);
      return db.prepare(`
        ${selectTransactionsSql}
        WHERE transactions.workspace_id = ?
        ORDER BY transactions.transaction_date DESC, transactions.created_at DESC
      `).all(clientKey).map(mapTransaction);
    },

    async createTransaction(clientKey, { amount, type, category, date, note, source }) {
      ensureWorkspace(clientKey);
      const categoryRow = resolveCategory(clientKey, category, type);
      const id = randomUUID();
      const timestamp = nowIso();

      db.prepare(`
        INSERT INTO transactions (
          id,
          workspace_id,
          amount,
          type,
          category_id,
          transaction_date,
          note,
          source,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, clientKey, amount, type, categoryRow?.id ?? null, date, note, source, timestamp);

      return mapTransaction(
        db.prepare(`
          ${selectTransactionsSql}
          WHERE transactions.id = ? AND transactions.workspace_id = ?
        `).get(id, clientKey),
      );
    },

    async updateTransaction(clientKey, id, { amount, type, category, date, note, source }) {
      ensureWorkspace(clientKey);
      const categoryRow = resolveCategory(clientKey, category, type);

      db.prepare(`
        UPDATE transactions
        SET amount = ?, type = ?, category_id = ?, transaction_date = ?, note = ?, source = ?
        WHERE id = ? AND workspace_id = ?
      `).run(amount, type, categoryRow?.id ?? null, date, note, source, id, clientKey);

      return mapTransaction(
        db.prepare(`
          ${selectTransactionsSql}
          WHERE transactions.id = ? AND transactions.workspace_id = ?
        `).get(id, clientKey),
      );
    },

    async deleteTransaction(clientKey, id) {
      ensureWorkspace(clientKey);
      db.prepare("DELETE FROM transactions WHERE id = ? AND workspace_id = ?").run(id, clientKey);
    },

    async getTelegramState(clientKey) {
      return getTelegramState(clientKey);
    },

    async updateTelegramState(clientKey, payload) {
      ensureWorkspace(clientKey);
      const current = selectTelegramSettingsStatement.get(clientKey);
      const nextConnected = payload.connected === false ? 0 : current.connected;
      const timestamp = nowIso();

      db.prepare(`
        UPDATE telegram_settings
        SET connected = ?, daily_digest = ?, monthly_summary = ?, updated_at = ?
        WHERE workspace_id = ?
      `).run(
        nextConnected,
        Number(payload.dailyDigest ?? Boolean(current.dailyDigest)),
        Number(payload.monthlySummary ?? Boolean(current.monthlySummary)),
        timestamp,
        clientKey,
      );

      if (payload.connected === false) {
        db.prepare(`
          UPDATE workspaces
          SET telegram_chat_id = NULL,
              telegram_username = NULL,
              telegram_display_name = NULL,
              linked_at = NULL,
              updated_at = ?
          WHERE client_key = ?
        `).run(timestamp, clientKey);
      }

      return getTelegramState(clientKey);
    },

    async disconnectTelegram(clientKey) {
      ensureWorkspace(clientKey);
      const timestamp = nowIso();

      db.prepare(`
        UPDATE workspaces
        SET telegram_chat_id = NULL,
            telegram_username = NULL,
            telegram_display_name = NULL,
            linked_at = NULL,
            updated_at = ?
        WHERE client_key = ?
      `).run(timestamp, clientKey);

      db.prepare(`
        UPDATE telegram_settings
        SET connected = 0, updated_at = ?
        WHERE workspace_id = ?
      `).run(timestamp, clientKey);

      return getTelegramState(clientKey);
    },

    async regenerateLinkCode(clientKey) {
      ensureWorkspace(clientKey);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const nextCode = generateLinkCode();
          db.prepare(`
            UPDATE workspaces
            SET link_code = ?, updated_at = ?
            WHERE client_key = ?
          `).run(nextCode, nowIso(), clientKey);
          return getTelegramState(clientKey);
        } catch (error) {
          if (error?.code === "SQLITE_CONSTRAINT_UNIQUE") {
            continue;
          }
          throw error;
        }
      }

      throw new Error("Kode Telegram tidak dapat diperbarui.");
    },

    async createReceiptDraft(clientKey, { imageName, merchant, extractedText, totalAmount, transactionDate, categoryName, note }) {
      ensureWorkspace(clientKey);
      const id = randomUUID();
      db.prepare(`
        INSERT INTO receipts (
          id,
          workspace_id,
          image_name,
          merchant,
          extracted_text,
          total_amount,
          transaction_date,
          category_name,
          note,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, clientKey, imageName, merchant, extractedText, totalAmount, transactionDate, categoryName, note, nowIso());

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

    async getBootstrap(clientKey) {
      ensureWorkspace(clientKey);
      const [categories, transactions, telegram] = await Promise.all([
        this.listCategories(clientKey),
        this.listTransactions(clientKey),
        this.getTelegramState(clientKey),
      ]);

      return { categories, transactions, telegram };
    },

    async getWorkspaceByLinkCode(code) {
      return mapWorkspace(selectWorkspaceByCodeStatement.get(normalizeLinkCode(code)));
    },

    async getWorkspaceByTelegramChatId(chatId) {
      return mapWorkspace(selectWorkspaceByChatStatement.get(String(chatId)));
    },

    async linkTelegramWorkspace(code, { chatId, username, displayName }) {
      const workspace = mapWorkspace(selectWorkspaceByCodeStatement.get(normalizeLinkCode(code)));
      if (!workspace) {
        return null;
      }

      const timestamp = nowIso();
      const bindWorkspace = db.transaction(() => {
        db.prepare(`
          UPDATE workspaces
          SET telegram_chat_id = NULL,
              telegram_username = NULL,
              telegram_display_name = NULL,
              linked_at = NULL,
              updated_at = ?
          WHERE telegram_chat_id = ? AND client_key != ?
        `).run(timestamp, String(chatId), workspace.clientKey);

        db.prepare(`
          UPDATE workspaces
          SET telegram_chat_id = ?,
              telegram_username = ?,
              telegram_display_name = ?,
              linked_at = ?,
              updated_at = ?
          WHERE client_key = ?
        `).run(String(chatId), username ?? null, displayName ?? null, timestamp, timestamp, workspace.clientKey);

        db.prepare(`
          UPDATE telegram_settings
          SET connected = 1, updated_at = ?
          WHERE workspace_id = ?
        `).run(timestamp, workspace.clientKey);
      });

      bindWorkspace();
      return mapWorkspace(selectWorkspaceStatement.get(workspace.clientKey));
    },

    async recordTelegramMessage(clientKey, { text, status, time, direction = "inbound" }) {
      ensureWorkspace(clientKey);
      const id = randomUUID();
      const createdAt = nowIso();

      db.prepare(`
        INSERT INTO telegram_messages (
          id,
          workspace_id,
          text,
          status,
          time,
          direction,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, clientKey, text, status, time, direction, createdAt);

      return { id, text, status, time, direction, createdAt };
    },
  };
}

function createPostgresRepository(databaseUrl) {
  const useSsl = !/localhost|127\.0\.0\.1/i.test(databaseUrl);
  const sql = postgres(databaseUrl, {
    prepare: false,
    max: 1,
    ssl: useSsl ? "require" : undefined,
  });

  const initPromise = sql.unsafe(`
    CREATE TABLE IF NOT EXISTS workspaces (
      client_key TEXT PRIMARY KEY,
      link_code TEXT NOT NULL UNIQUE,
      telegram_chat_id TEXT UNIQUE,
      telegram_username TEXT,
      telegram_display_name TEXT,
      linked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS categories_workspace_name_idx
      ON categories (workspace_id, lower(name));

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      amount BIGINT NOT NULL CHECK(amount >= 0),
      type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      transaction_date DATE NOT NULL,
      note TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('manual', 'telegram', 'ocr')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      image_name TEXT NOT NULL,
      merchant TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      total_amount BIGINT NOT NULL,
      transaction_date DATE NOT NULL,
      category_name TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS telegram_settings (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces(client_key) ON DELETE CASCADE,
      connected BOOLEAN NOT NULL DEFAULT FALSE,
      daily_digest BOOLEAN NOT NULL DEFAULT TRUE,
      monthly_summary BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS telegram_messages (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(client_key) ON DELETE CASCADE,
      text TEXT NOT NULL,
      status TEXT NOT NULL,
      time TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'inbound',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  async function ensureWorkspace(clientKey) {
    await initPromise;
    const [existing] = await sql`
      SELECT
        client_key AS "clientKey",
        link_code AS "linkCode",
        telegram_chat_id AS "telegramChatId",
        telegram_username AS "telegramUsername",
        telegram_display_name AS "telegramDisplayName",
        linked_at AS "linkedAt",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM workspaces
      WHERE client_key = ${clientKey}
    `;

    if (existing) {
      return mapWorkspace(existing);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const timestamp = nowIso();
      const linkCode = generateLinkCode();

      try {
        await sql.begin(async (trx) => {
          await trx`
            INSERT INTO workspaces (
              client_key,
              link_code,
              created_at,
              updated_at
            ) VALUES (${clientKey}, ${linkCode}, ${timestamp}, ${timestamp})
          `;

          await trx`
            INSERT INTO telegram_settings (
              workspace_id,
              connected,
              daily_digest,
              monthly_summary,
              updated_at
            ) VALUES (${clientKey}, FALSE, TRUE, TRUE, ${timestamp})
          `;

          for (const category of starterCategories) {
            await trx`
              INSERT INTO categories (id, workspace_id, name, type, created_at)
              VALUES (${randomUUID()}, ${clientKey}, ${category.name}, ${category.type}, ${timestamp})
            `;
          }
        });

        const [workspace] = await sql`
          SELECT
            client_key AS "clientKey",
            link_code AS "linkCode",
            telegram_chat_id AS "telegramChatId",
            telegram_username AS "telegramUsername",
            telegram_display_name AS "telegramDisplayName",
            linked_at AS "linkedAt",
            created_at AS "createdAt",
            updated_at AS "updatedAt"
          FROM workspaces
          WHERE client_key = ${clientKey}
        `;

        return mapWorkspace(workspace);
      } catch (error) {
        if (error?.code === "23505") {
          const [workspace] = await sql`
            SELECT
              client_key AS "clientKey",
              link_code AS "linkCode",
              telegram_chat_id AS "telegramChatId",
              telegram_username AS "telegramUsername",
              telegram_display_name AS "telegramDisplayName",
              linked_at AS "linkedAt",
              created_at AS "createdAt",
              updated_at AS "updatedAt"
            FROM workspaces
            WHERE client_key = ${clientKey}
          `;

          if (workspace) {
            return mapWorkspace(workspace);
          }
          continue;
        }

        throw error;
      }
    }

    throw new Error("Workspace tidak dapat dibuat.");
  }

  async function resolveCategory(workspaceId, name, type) {
    if (!name) {
      return null;
    }

    const trimmedName = name.trim();
    const [existing] = await sql`
      SELECT id, name, type, created_at AS "createdAt"
      FROM categories
      WHERE workspace_id = ${workspaceId} AND lower(name) = lower(${trimmedName})
      LIMIT 1
    `;

    if (existing) {
      return existing;
    }

    try {
      await sql`
        INSERT INTO categories (id, workspace_id, name, type, created_at)
        VALUES (${randomUUID()}, ${workspaceId}, ${trimmedName}, ${type}, ${nowIso()})
      `;
    } catch (error) {
      if (error?.code !== "23505") {
        throw error;
      }
    }

    const [row] = await sql`
      SELECT id, name, type, created_at AS "createdAt"
      FROM categories
      WHERE workspace_id = ${workspaceId} AND lower(name) = lower(${trimmedName})
      LIMIT 1
    `;

    return row ?? null;
  }

  async function getTelegramState(clientKey) {
    const workspace = await ensureWorkspace(clientKey);
    const [settings] = await sql`
      SELECT
        connected,
        daily_digest AS "dailyDigest",
        monthly_summary AS "monthlySummary",
        updated_at AS "updatedAt"
      FROM telegram_settings
      WHERE workspace_id = ${clientKey}
    `;

    const messages = await sql`
      SELECT
        id,
        text,
        status,
        time,
        direction,
        created_at AS "createdAt"
      FROM telegram_messages
      WHERE workspace_id = ${clientKey}
      ORDER BY created_at DESC
      LIMIT 8
    `;

    return buildTelegramState(workspace, settings, messages.map(mapTelegramMessage));
  }

  const selectTransactionsSql = `
    SELECT
      transactions.id AS "id",
      transactions.amount AS "amount",
      transactions.type AS "type",
      transactions.category_id AS "categoryId",
      transactions.transaction_date::text AS "transactionDate",
      transactions.note AS "note",
      transactions.source AS "source",
      transactions.created_at AS "createdAt",
      categories.name AS "categoryName"
    FROM transactions
    LEFT JOIN categories ON categories.id = transactions.category_id
  `;

  return {
    async close() {
      await sql.end({ timeout: 0 });
    },

    async listCategories(clientKey) {
      await ensureWorkspace(clientKey);
      return sql`
        SELECT id, name, type, created_at AS "createdAt"
        FROM categories
        WHERE workspace_id = ${clientKey}
        ORDER BY type, name
      `;
    },

    async createCategory(clientKey, { name, type }) {
      await ensureWorkspace(clientKey);
      const id = randomUUID();
      const timestamp = nowIso();
      await sql`
        INSERT INTO categories (id, workspace_id, name, type, created_at)
        VALUES (${id}, ${clientKey}, ${name.trim()}, ${type}, ${timestamp})
      `;

      const [category] = await sql`
        SELECT id, name, type, created_at AS "createdAt"
        FROM categories
        WHERE id = ${id} AND workspace_id = ${clientKey}
      `;

      return category;
    },

    async updateCategory(clientKey, id, { name, type }) {
      await ensureWorkspace(clientKey);
      await sql`
        UPDATE categories
        SET name = ${name.trim()}, type = ${type}
        WHERE id = ${id} AND workspace_id = ${clientKey}
      `;

      const [category] = await sql`
        SELECT id, name, type, created_at AS "createdAt"
        FROM categories
        WHERE id = ${id} AND workspace_id = ${clientKey}
      `;

      return category;
    },

    async deleteCategory(clientKey, id) {
      await ensureWorkspace(clientKey);
      await sql`DELETE FROM categories WHERE id = ${id} AND workspace_id = ${clientKey}`;
    },

    async listTransactions(clientKey) {
      await ensureWorkspace(clientKey);
      const rows = await sql.unsafe(`
        ${selectTransactionsSql}
        WHERE transactions.workspace_id = $1
        ORDER BY transactions.transaction_date DESC, transactions.created_at DESC
      `, [clientKey]);

      return rows.map(mapTransaction);
    },

    async createTransaction(clientKey, { amount, type, category, date, note, source }) {
      await ensureWorkspace(clientKey);
      const categoryRow = await resolveCategory(clientKey, category, type);
      const id = randomUUID();
      const timestamp = nowIso();

      await sql`
        INSERT INTO transactions (
          id,
          workspace_id,
          amount,
          type,
          category_id,
          transaction_date,
          note,
          source,
          created_at
        ) VALUES (
          ${id},
          ${clientKey},
          ${amount},
          ${type},
          ${categoryRow?.id ?? null},
          ${date},
          ${note},
          ${source},
          ${timestamp}
        )
      `;

      const [transaction] = await sql.unsafe(`
        ${selectTransactionsSql}
        WHERE transactions.id = $1 AND transactions.workspace_id = $2
      `, [id, clientKey]);

      return mapTransaction(transaction);
    },

    async updateTransaction(clientKey, id, { amount, type, category, date, note, source }) {
      await ensureWorkspace(clientKey);
      const categoryRow = await resolveCategory(clientKey, category, type);

      await sql`
        UPDATE transactions
        SET amount = ${amount},
            type = ${type},
            category_id = ${categoryRow?.id ?? null},
            transaction_date = ${date},
            note = ${note},
            source = ${source}
        WHERE id = ${id} AND workspace_id = ${clientKey}
      `;

      const [transaction] = await sql.unsafe(`
        ${selectTransactionsSql}
        WHERE transactions.id = $1 AND transactions.workspace_id = $2
      `, [id, clientKey]);

      return mapTransaction(transaction);
    },

    async deleteTransaction(clientKey, id) {
      await ensureWorkspace(clientKey);
      await sql`DELETE FROM transactions WHERE id = ${id} AND workspace_id = ${clientKey}`;
    },

    async getTelegramState(clientKey) {
      return getTelegramState(clientKey);
    },

    async updateTelegramState(clientKey, payload) {
      await ensureWorkspace(clientKey);
      const [settings] = await sql`
        SELECT connected, daily_digest AS "dailyDigest", monthly_summary AS "monthlySummary"
        FROM telegram_settings
        WHERE workspace_id = ${clientKey}
      `;

      await sql`
        UPDATE telegram_settings
        SET connected = ${payload.connected === false ? false : Boolean(settings.connected)},
            daily_digest = ${payload.dailyDigest ?? Boolean(settings.dailyDigest)},
            monthly_summary = ${payload.monthlySummary ?? Boolean(settings.monthlySummary)},
            updated_at = ${nowIso()}
        WHERE workspace_id = ${clientKey}
      `;

      if (payload.connected === false) {
        await sql`
          UPDATE workspaces
          SET telegram_chat_id = NULL,
              telegram_username = NULL,
              telegram_display_name = NULL,
              linked_at = NULL,
              updated_at = ${nowIso()}
          WHERE client_key = ${clientKey}
        `;
      }

      return getTelegramState(clientKey);
    },

    async disconnectTelegram(clientKey) {
      await ensureWorkspace(clientKey);
      const timestamp = nowIso();

      await sql`
        UPDATE workspaces
        SET telegram_chat_id = NULL,
            telegram_username = NULL,
            telegram_display_name = NULL,
            linked_at = NULL,
            updated_at = ${timestamp}
        WHERE client_key = ${clientKey}
      `;

      await sql`
        UPDATE telegram_settings
        SET connected = FALSE, updated_at = ${timestamp}
        WHERE workspace_id = ${clientKey}
      `;

      return getTelegramState(clientKey);
    },

    async regenerateLinkCode(clientKey) {
      await ensureWorkspace(clientKey);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          const nextCode = generateLinkCode();
          await sql`
            UPDATE workspaces
            SET link_code = ${nextCode}, updated_at = ${nowIso()}
            WHERE client_key = ${clientKey}
          `;
          return getTelegramState(clientKey);
        } catch (error) {
          if (error?.code === "23505") {
            continue;
          }
          throw error;
        }
      }

      throw new Error("Kode Telegram tidak dapat diperbarui.");
    },

    async createReceiptDraft(clientKey, { imageName, merchant, extractedText, totalAmount, transactionDate, categoryName, note }) {
      await ensureWorkspace(clientKey);
      const id = randomUUID();
      await sql`
        INSERT INTO receipts (
          id,
          workspace_id,
          image_name,
          merchant,
          extracted_text,
          total_amount,
          transaction_date,
          category_name,
          note,
          created_at
        ) VALUES (
          ${id},
          ${clientKey},
          ${imageName},
          ${merchant},
          ${extractedText},
          ${totalAmount},
          ${transactionDate},
          ${categoryName},
          ${note},
          ${nowIso()}
        )
      `;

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

    async getBootstrap(clientKey) {
      const [categories, transactions, telegram] = await Promise.all([
        this.listCategories(clientKey),
        this.listTransactions(clientKey),
        this.getTelegramState(clientKey),
      ]);

      return { categories, transactions, telegram };
    },

    async getWorkspaceByLinkCode(code) {
      await initPromise;
      const [workspace] = await sql`
        SELECT
          client_key AS "clientKey",
          link_code AS "linkCode",
          telegram_chat_id AS "telegramChatId",
          telegram_username AS "telegramUsername",
          telegram_display_name AS "telegramDisplayName",
          linked_at AS "linkedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM workspaces
        WHERE link_code = ${normalizeLinkCode(code)}
      `;

      return mapWorkspace(workspace);
    },

    async getWorkspaceByTelegramChatId(chatId) {
      await initPromise;
      const [workspace] = await sql`
        SELECT
          client_key AS "clientKey",
          link_code AS "linkCode",
          telegram_chat_id AS "telegramChatId",
          telegram_username AS "telegramUsername",
          telegram_display_name AS "telegramDisplayName",
          linked_at AS "linkedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM workspaces
        WHERE telegram_chat_id = ${String(chatId)}
      `;

      return mapWorkspace(workspace);
    },

    async linkTelegramWorkspace(code, { chatId, username, displayName }) {
      await initPromise;
      const [workspace] = await sql`
        SELECT
          client_key AS "clientKey",
          link_code AS "linkCode",
          telegram_chat_id AS "telegramChatId",
          telegram_username AS "telegramUsername",
          telegram_display_name AS "telegramDisplayName",
          linked_at AS "linkedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM workspaces
        WHERE link_code = ${normalizeLinkCode(code)}
      `;

      if (!workspace) {
        return null;
      }

      const timestamp = nowIso();
      await sql.begin(async (trx) => {
        await trx`
          UPDATE workspaces
          SET telegram_chat_id = NULL,
              telegram_username = NULL,
              telegram_display_name = NULL,
              linked_at = NULL,
              updated_at = ${timestamp}
          WHERE telegram_chat_id = ${String(chatId)} AND client_key != ${workspace.clientKey}
        `;

        await trx`
          UPDATE workspaces
          SET telegram_chat_id = ${String(chatId)},
              telegram_username = ${username ?? null},
              telegram_display_name = ${displayName ?? null},
              linked_at = ${timestamp},
              updated_at = ${timestamp}
          WHERE client_key = ${workspace.clientKey}
        `;

        await trx`
          UPDATE telegram_settings
          SET connected = TRUE, updated_at = ${timestamp}
          WHERE workspace_id = ${workspace.clientKey}
        `;
      });

      const [linkedWorkspace] = await sql`
        SELECT
          client_key AS "clientKey",
          link_code AS "linkCode",
          telegram_chat_id AS "telegramChatId",
          telegram_username AS "telegramUsername",
          telegram_display_name AS "telegramDisplayName",
          linked_at AS "linkedAt",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM workspaces
        WHERE client_key = ${workspace.clientKey}
      `;

      return mapWorkspace(linkedWorkspace);
    },

    async recordTelegramMessage(clientKey, { text, status, time, direction = "inbound" }) {
      await ensureWorkspace(clientKey);
      const id = randomUUID();
      const createdAt = nowIso();

      await sql`
        INSERT INTO telegram_messages (
          id,
          workspace_id,
          text,
          status,
          time,
          direction,
          created_at
        ) VALUES (
          ${id},
          ${clientKey},
          ${text},
          ${status},
          ${time},
          ${direction},
          ${createdAt}
        )
      `;

      return { id, text, status, time, direction, createdAt };
    },
  };
}

export function createRepository(databasePath = process.env.DATABASE_PATH) {
  if (process.env.DATABASE_URL) {
    return createPostgresRepository(process.env.DATABASE_URL);
  }

  return createSqliteRepository(databasePath || ensureDatabasePath());
}

export function createTestRepository(filename = ":memory:") {
  return createSqliteRepository(filename);
}
