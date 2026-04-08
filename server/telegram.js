const incomeKeywordGroups = [
  { label: "Gaji", keywords: ["gaji", "salary", "bonus", "payroll"] },
  { label: "Freelance", keywords: ["freelance", "project", "client", "invoice"] },
];

const expenseKeywordGroups = [
  { label: "Makanan", keywords: ["makan", "warung", "kopi", "lunch", "dinner", "snack"] },
  { label: "Transport", keywords: ["parkir", "bensin", "transport", "ojek", "grab", "gojek", "tol"] },
  { label: "Tagihan", keywords: ["tagihan", "internet", "listrik", "air", "wifi", "pln"] },
];

function normalizeBaseUrl(value) {
  return String(value || "").replace(/\/+$/, "");
}

function getNowParts(timeZone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = Object.fromEntries(formatter.formatToParts(new Date()).map((part) => [part.type, part.value]));
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    monthKey: `${parts.year}-${parts.month}`,
    timeLabel: `${parts.hour}:${parts.minute}`,
    dayLabel: new Intl.DateTimeFormat("id-ID", {
      timeZone,
      dateStyle: "full",
    }).format(new Date()),
    monthLabel: new Intl.DateTimeFormat("id-ID", {
      timeZone,
      month: "long",
      year: "numeric",
    }).format(new Date()),
  };
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

function titleCase(value) {
  return String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function pickCategory(text, categories) {
  const normalized = text.toLowerCase();
  const knownGroups = [...incomeKeywordGroups, ...expenseKeywordGroups];

  for (const group of knownGroups) {
    if (group.keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))) {
      const matched = categories.find((category) => category.name.toLowerCase() === group.label.toLowerCase());
      if (matched) {
        return matched;
      }

      return {
        name: group.label,
        type: incomeKeywordGroups.some((entry) => entry.label === group.label) ? "income" : "expense",
      };
    }
  }

  const directMatch = categories
    .slice()
    .sort((left, right) => right.name.length - left.name.length)
    .find((category) => normalized.includes(category.name.toLowerCase()) || category.name.toLowerCase().includes(normalized));

  if (directMatch) {
    return directMatch;
  }

  const firstWord = normalized.split(/\s+/).find(Boolean) || "Catatan";
  const inferredType = incomeKeywordGroups.some((group) => group.keywords.some((keyword) => normalized.includes(keyword)))
    ? "income"
    : "expense";

  return {
    name: titleCase(firstWord),
    type: inferredType,
  };
}

function parseTransactionMessage(text, categories) {
  const matches = [...text.matchAll(/(\d[\d.,]*)/g)];
  if (!matches.length) {
    return null;
  }

  const lastMatch = matches.at(-1);
  const amount = Number(lastMatch[1].replace(/[^\d]/g, ""));
  if (!amount) {
    return null;
  }

  const rawNote = text.replace(lastMatch[0], " ").replace(/\s+/g, " ").trim();
  const note = titleCase(rawNote || "Transaksi Telegram");
  const category = pickCategory(rawNote || note, categories);

  return {
    amount,
    type: category.type,
    category: category.name,
    note,
  };
}

function buildHelpText(botUsername) {
  const botLine = botUsername ? `Bot: @${botUsername}` : "Bot siap menerima transaksi harian.";
  return [
    "Perintah tersedia:",
    "/start KODE untuk menghubungkan akun",
    "/help untuk melihat bantuan",
    "/today untuk ringkasan hari ini",
    "/monthly untuk ringkasan bulan berjalan",
    "/report untuk laporan bulanan singkat",
    "",
    "Contoh input transaksi:",
    "makan 25000",
    "gaji 5000000",
    "parkir 5000",
    "",
    botLine,
  ].join("\n");
}

function buildSummaryText(label, transactions) {
  const income = transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
  const expense = transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
  const balance = income - expense;
  const lines = transactions.slice(0, 5).map((item) => `• ${item.category}: ${formatCurrency(item.amount)}`);

  return [
    label,
    `Pemasukan: ${formatCurrency(income)}`,
    `Pengeluaran: ${formatCurrency(expense)}`,
    `Selisih: ${formatCurrency(balance)}`,
    "",
    lines.length ? lines.join("\n") : "Belum ada transaksi pada periode ini.",
  ].join("\n");
}

export function createTelegramService({
  repository,
  botToken = process.env.TELEGRAM_BOT_TOKEN,
  mode = process.env.TELEGRAM_MODE || "polling",
  baseUrl = process.env.APP_BASE_URL,
  webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET,
  botUsername = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, ""),
  timezone = process.env.APP_TIMEZONE || "Asia/Jakarta",
  fetchImpl = fetch,
} = {}) {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const enabled = Boolean(botToken);
  const webhookUrl = enabled && mode === "webhook" && normalizedBaseUrl
    ? `${normalizedBaseUrl}/api/telegram/webhook`
    : "";
  let setupPromise;

  async function callTelegram(method, payload) {
    if (!enabled) {
      return null;
    }

    const response = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      const reason = result.description || `Telegram request gagal untuk ${method}.`;
      throw new Error(reason);
    }

    return result.result;
  }

  async function sendMessage(chatId, text) {
    if (!enabled) {
      return null;
    }

    return callTelegram("sendMessage", {
      chat_id: chatId,
      text,
    });
  }

  async function ensureWebhook() {
    if (!enabled || mode !== "webhook" || !webhookUrl) {
      return;
    }

    if (!setupPromise) {
      setupPromise = callTelegram("setWebhook", {
        url: webhookUrl,
        secret_token: webhookSecret || undefined,
        allowed_updates: ["message"],
      }).catch((error) => {
        setupPromise = null;
        console.error("Telegram webhook setup gagal:", error.message);
      });
    }

    await setupPromise;
  }

  async function resolveWorkspace(chatId) {
    return repository.getWorkspaceByTelegramChatId(String(chatId));
  }

  async function replyNotLinked(chatId) {
    await sendMessage(
      chatId,
      "Akun Telegram belum terhubung. Buka halaman Telegram di aplikasi, salin kode link, lalu kirim /start KODE.",
    );
  }

  async function handleCommand(chatId, workspace, text) {
    const { dateKey, monthKey, dayLabel, monthLabel, timeLabel } = getNowParts(timezone);
    const command = text.split(/\s+/)[0].toLowerCase();

    if (!workspace) {
      await replyNotLinked(chatId);
      return { status: "Akun belum terhubung", timeLabel };
    }

    const transactions = await repository.listTransactions(workspace.clientKey);

    if (command === "/help") {
      await sendMessage(chatId, buildHelpText(botUsername));
      return { status: "Bantuan dikirim", timeLabel };
    }

    if (command === "/today") {
      const todayTransactions = transactions.filter((item) => item.date === dateKey);
      await sendMessage(chatId, buildSummaryText(`Laporan hari ini\n${dayLabel}`, todayTransactions));
      return { status: "Laporan harian dikirim", timeLabel };
    }

    if (command === "/monthly" || command === "/report") {
      const monthlyTransactions = transactions.filter((item) => item.date.startsWith(monthKey));
      await sendMessage(chatId, buildSummaryText(`Ringkasan ${monthLabel}`, monthlyTransactions));
      return { status: "Laporan bulanan dikirim", timeLabel };
    }

    await sendMessage(chatId, buildHelpText(botUsername));
    return { status: "Perintah tidak dikenali", timeLabel };
  }

  return {
    enabled,
    getRuntimeState() {
      return {
        enabled,
        mode,
        botUsername,
        webhookUrl,
      };
    },

    async ensureReady() {
      await ensureWebhook();
    },

    async handleUpdate(update) {
      const message = update?.message;
      if (!message?.chat?.id || !message.text) {
        return { handled: false };
      }

      await ensureWebhook();

      const chatId = String(message.chat.id);
      const text = message.text.trim();
      const username = message.from?.username ?? null;
      const displayName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || null;
      const { timeLabel, dateKey } = getNowParts(timezone);

      if (/^\/start\b/i.test(text)) {
        const [, rawCode = ""] = text.split(/\s+/, 2);
        if (!rawCode) {
          await sendMessage(
            chatId,
            "Kirim /start KODE untuk menghubungkan akun. Kode bisa Anda salin dari halaman Telegram di aplikasi.",
          );
          return { handled: true };
        }

        const workspace = await repository.linkTelegramWorkspace(rawCode, { chatId, username, displayName });
        if (!workspace) {
          await sendMessage(chatId, "Kode link tidak valid atau sudah kedaluwarsa. Buat kode baru dari aplikasi lalu coba lagi.");
          return { handled: true };
        }

        await repository.recordTelegramMessage(workspace.clientKey, {
          text,
          status: "Telegram berhasil terhubung",
          time: timeLabel,
        });

        await sendMessage(
          chatId,
          `Akun berhasil terhubung. Mulai sekarang Anda bisa kirim transaksi biasa seperti "makan 25000".\n\n${buildHelpText(botUsername)}`,
        );

        return { handled: true };
      }

      const workspace = await resolveWorkspace(chatId);

      if (/^\//.test(text)) {
        const result = await handleCommand(chatId, workspace, text);
        if (workspace) {
          await repository.recordTelegramMessage(workspace.clientKey, {
            text,
            status: result.status,
            time: result.timeLabel,
          });
        }
        return { handled: true };
      }

      if (!workspace) {
        await replyNotLinked(chatId);
        return { handled: true };
      }

      const categories = await repository.listCategories(workspace.clientKey);
      const parsed = parseTransactionMessage(text, categories);

      if (!parsed) {
        await repository.recordTelegramMessage(workspace.clientKey, {
          text,
          status: "Format pesan tidak dikenali",
          time: timeLabel,
        });
        await sendMessage(chatId, "Format transaksi belum terbaca. Contoh: makan 25000 atau gaji 5000000.");
        return { handled: true };
      }

      const transaction = await repository.createTransaction(workspace.clientKey, {
        amount: parsed.amount,
        type: parsed.type,
        category: parsed.category,
        date: dateKey,
        note: parsed.note,
        source: "telegram",
      });

      await repository.recordTelegramMessage(workspace.clientKey, {
        text,
        status: `Tersimpan sebagai ${transaction.category}`,
        time: timeLabel,
      });

      await sendMessage(
        chatId,
        `Transaksi tersimpan:\n${transaction.category} • ${formatCurrency(transaction.amount)}\n${transaction.note}`,
      );

      return { handled: true };
    },
  };
}
