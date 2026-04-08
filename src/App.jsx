import { startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  createCategory,
  createTransaction,
  disconnectTelegram,
  deleteCategory,
  deleteTransaction,
  extractReceipt,
  fetchBootstrap,
  regenerateTelegramLinkCode,
  updateCategory,
  updateTelegram,
  updateTransaction,
} from "./api";
import CategoriesSection from "./components/CategoriesSection";
import OCRSection from "./components/OCRSection";
import OverviewSection from "./components/OverviewSection";
import ReportsSection from "./components/ReportsSection";
import TelegramSection from "./components/TelegramSection";
import TransactionHistorySection from "./components/TransactionHistorySection";
import TransactionsSection from "./components/TransactionsSection";
import { MetricCard } from "./components/common";
import {
  emptyCategoryDraft,
  emptyTransactionDraft,
  initialReceiptDraft,
  navigationItems,
} from "./data";
import { buildMonthlyTrend, formatCurrency, getFilteredTransactions, getMonthKey, toInputDate } from "./utils";

function App() {
  const [activeSection, setActiveSection] = useState("overview");
  const [expandedMenus, setExpandedMenus] = useState({ transactions: true });
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [transactionDraft, setTransactionDraft] = useState(emptyTransactionDraft);
  const [editingTransactionId, setEditingTransactionId] = useState(null);
  const [categoryDraft, setCategoryDraft] = useState(emptyCategoryDraft);
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [reportRange, setReportRange] = useState("monthly");
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [historyMonth, setHistoryMonth] = useState(new Date().toISOString().slice(0, 7));
  const [receiptPreview, setReceiptPreview] = useState("");
  const [receiptDraft, setReceiptDraft] = useState(initialReceiptDraft);
  const [receiptStage, setReceiptStage] = useState(3);
  const [telegramState, setTelegramState] = useState({
    connected: false,
    dailyDigest: false,
    monthlySummary: false,
    messages: [],
    linkCode: "",
    linkedChat: "",
    botUsername: "",
  });
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [appError, setAppError] = useState("");
  const [isErrorDismissed, setIsErrorDismissed] = useState(false);

  const isTransactionsActive = activeSection.startsWith("transactions-");
  const isTransactionsMenuOpen = expandedMenus.transactions || isTransactionsActive;

  useEffect(() => {
    document.title = "Finance Tracker";
  }, []);

  useEffect(() => {
    return () => {
      if (receiptPreview) {
        URL.revokeObjectURL(receiptPreview);
      }
    };
  }, [receiptPreview]);

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (!categories.length) {
      return;
    }

    setTransactionDraft((current) => {
      if (current.category) {
        return current;
      }

      const fallback = categories.find((category) => category.type === current.type)?.name ?? "";
      return { ...current, category: fallback };
    });

    setReceiptDraft((current) => {
      if (current.category) {
        return current;
      }

      const fallback = categories.find((category) => category.type === "expense")?.name ?? "";
      return { ...current, category: fallback };
    });
  }, [categories]);

  const monthlyTransactions = useMemo(
    () =>
      transactions
        .filter((transaction) => getMonthKey(transaction.date) === historyMonth)
        .sort((left, right) => new Date(right.date) - new Date(left.date)),
    [historyMonth, transactions],
  );

  const filteredTransactions = useMemo(() => {
    const query = deferredSearchTerm.trim().toLowerCase();

    if (!query) {
      return monthlyTransactions;
    }

    return monthlyTransactions.filter((transaction) => {
      const haystack = `${transaction.note} ${transaction.category} ${transaction.source}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [deferredSearchTerm, monthlyTransactions]);

  const reportTransactions = useMemo(
    () => getFilteredTransactions(transactions, reportRange),
    [reportRange, transactions],
  );

  const totalIncome = transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
  const totalExpense = transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
  const balance = totalIncome - totalExpense;
  const reportIncome = reportTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
  const reportExpense = reportTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
  const trend = buildMonthlyTrend(transactions);

  const expenseBreakdown = categories
    .filter((category) => category.type === "expense")
    .map((category) => ({
      name: category.name,
      amount: reportTransactions
        .filter((transaction) => transaction.type === "expense" && transaction.category === category.name)
        .reduce((sum, transaction) => sum + transaction.amount, 0),
    }))
    .filter((entry) => entry.amount > 0)
    .sort((left, right) => right.amount - left.amount);

  const monthlyIncomeTotal = monthlyTransactions
    .filter((transaction) => transaction.type === "income")
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  const monthlyExpenseTotal = monthlyTransactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  async function loadBootstrap(showLoading = true) {
    if (showLoading) {
      setIsBootstrapping(true);
    }

    try {
      const data = await fetchBootstrap();
      const nextTransactions = data.transactions ?? [];
      setTransactions(nextTransactions);
      setCategories(data.categories ?? []);
      setTelegramState(data.telegram ?? {
        connected: false,
        dailyDigest: false,
        monthlySummary: false,
        messages: [],
        linkCode: "",
        linkedChat: "",
        botUsername: "",
      });
      if (nextTransactions.length) {
        const latestMonth = getMonthKey(nextTransactions[0].date);
        setHistoryMonth((current) => (nextTransactions.some((transaction) => getMonthKey(transaction.date) === current) ? current : latestMonth));
      }
      setAppError("");
      setIsErrorDismissed(false);
    } catch (error) {
      setAppError(error.message || "Gagal memuat data aplikasi.");
      setIsErrorDismissed(false);
    } finally {
      if (showLoading) {
        setIsBootstrapping(false);
      }
    }
  }

  function withMutation(action) {
    return async (...args) => {
      setIsMutating(true);
      setAppError("");
      setIsErrorDismissed(false);

      try {
        await action(...args);
      } catch (error) {
        setAppError(error.message || "Aksi gagal diproses.");
        setIsErrorDismissed(false);
      } finally {
        setIsMutating(false);
      }
    };
  }

  function resetTransactionForm() {
    setTransactionDraft({
      ...emptyTransactionDraft,
      category: categories.find((category) => category.type === emptyTransactionDraft.type)?.name ?? "",
      date: new Date().toISOString().slice(0, 10),
    });
    setEditingTransactionId(null);
  }

  function resetCategoryForm() {
    setCategoryDraft(emptyCategoryDraft);
    setEditingCategoryId(null);
  }

  const handleTransactionSubmit = withMutation(async (event) => {
    event.preventDefault();

    const payload = {
      amount: Number(transactionDraft.amount),
      type: transactionDraft.type,
      category: transactionDraft.category,
      date: transactionDraft.date,
      note: transactionDraft.note || "Tanpa catatan",
      source: transactionDraft.source,
    };

    if (editingTransactionId) {
      await updateTransaction(editingTransactionId, payload);
    } else {
      await createTransaction(payload);
    }

    resetTransactionForm();
    await loadBootstrap(false);
    startTransition(() => setActiveSection("transactions-history"));
  });

  function handleTransactionEdit(transaction) {
    startTransition(() => setActiveSection("transactions-form"));
    setEditingTransactionId(transaction.id);
    setTransactionDraft({
      amount: String(transaction.amount),
      type: transaction.type,
      category: transaction.category,
      date: toInputDate(transaction.date),
      note: transaction.note,
      source: transaction.source,
    });
  }

  const handleTransactionDelete = withMutation(async (id) => {
    await deleteTransaction(id);
    if (editingTransactionId === id) {
      resetTransactionForm();
    }
    await loadBootstrap(false);
  });

  const handleCategorySubmit = withMutation(async (event) => {
    event.preventDefault();

    const payload = {
      name: categoryDraft.name.trim(),
      type: categoryDraft.type,
    };

    if (!payload.name) {
      return;
    }

    if (editingCategoryId) {
      await updateCategory(editingCategoryId, payload);
    } else {
      await createCategory(payload);
    }

    resetCategoryForm();
    await loadBootstrap(false);
  });

  function handleCategoryEdit(category) {
    startTransition(() => setActiveSection("categories"));
    setEditingCategoryId(category.id);
    setCategoryDraft({ name: category.name, type: category.type });
  }

  const handleCategoryDelete = withMutation(async (category) => {
    await deleteCategory(category.id);
    if (editingCategoryId === category.id) {
      resetCategoryForm();
    }
    await loadBootstrap(false);
  });

  const handleReceiptUpload = withMutation(async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (receiptPreview) {
      URL.revokeObjectURL(receiptPreview);
    }

    const previewUrl = URL.createObjectURL(file);
    setReceiptPreview(previewUrl);

    const { draft } = await extractReceipt(file);
    setReceiptDraft({
      merchant: draft.merchant,
      total: String(draft.total),
      category: draft.category,
      date: draft.date,
      note: draft.note,
    });
    setReceiptStage(4);
  });

  const handleReceiptSave = withMutation(async () => {
    await createTransaction({
      amount: Number(receiptDraft.total),
      type: "expense",
      category: receiptDraft.category,
      date: receiptDraft.date,
      note: `${receiptDraft.merchant} - ${receiptDraft.note}`,
      source: "ocr",
    });

    await loadBootstrap(false);
    startTransition(() => setActiveSection("transactions-history"));
  });

  const syncTelegramState = withMutation(async (nextState) => {
    const { telegram } = await updateTelegram(nextState);
    setTelegramState(telegram);
  });

  const handleTelegramDisconnect = withMutation(async () => {
    const { telegram } = await disconnectTelegram();
    setTelegramState(telegram);
  });

  const handleTelegramCodeRefresh = withMutation(async () => {
    const { telegram } = await regenerateTelegramLinkCode();
    setTelegramState(telegram);
  });

  function handlePrintHistory() {
    const previousTitle = document.title;
    document.title = `Riwayat transaksi ${historyMonth}`;
    window.print();
    document.title = previousTitle;
  }

  function toggleMenu(id) {
    setExpandedMenus((current) => ({
      ...current,
      [id]: !current[id],
    }));
  }

  if (isBootstrapping) {
    return (
      <div className="app-shell loading-shell">
        <div className="loading-card">
          <p className="eyebrow">Finance Tracker</p>
          <h2>Memuat aplikasi...</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <p className="eyebrow">Finance Tracker</p>
        </div>

        <nav className="sidebar-nav">
          {navigationItems.map((item) =>
            item.children ? (
              <div key={item.id} className="nav-group">
                <button
                  type="button"
                  className={isTransactionsActive ? "nav-button nav-parent active" : "nav-button nav-parent"}
                  onClick={() => toggleMenu(item.id)}
                >
                  <span>{item.label}</span>
                  <span className={isTransactionsMenuOpen ? "nav-caret open" : "nav-caret"}>v</span>
                </button>

                {isTransactionsMenuOpen && (
                  <div className="nav-submenu">
                    {item.children.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        className={child.id === activeSection ? "nav-subbutton active" : "nav-subbutton"}
                        onClick={() => startTransition(() => setActiveSection(child.id))}
                      >
                        {child.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button
                key={item.id}
                type="button"
                className={item.id === activeSection ? "nav-button active" : "nav-button"}
                onClick={() => startTransition(() => setActiveSection(item.id))}
              >
                {item.label}
              </button>
            ),
          )}
        </nav>

        <div className="sidebar-card">
          <span className="status-dot" />
          <div>
            <strong>{telegramState.connected ? "Telegram aktif" : "Telegram nonaktif"}</strong>
          </div>
        </div>
      </aside>

      <main className="workspace">
        {((appError && !isErrorDismissed) || isMutating) && (
          <div className={appError ? "app-banner error" : "app-banner"}>
            <span>{appError || "Menyimpan perubahan..."}</span>
            {appError ? (
              <div className="app-banner-actions">
                <button type="button" className="secondary-button" onClick={() => loadBootstrap(false)}>
                  Coba lagi
                </button>
                <button
                  type="button"
                  className="banner-dismiss"
                  aria-label="Tutup notifikasi"
                  onClick={() => setIsErrorDismissed(true)}
                >
                  x
                </button>
              </div>
            ) : null}
          </div>
        )}

        <section className="hero-card">
          <div className="hero-top">
            <div className="hero-copy">
              <p className="eyebrow">Dashboard Utama</p>
              <h2>Kontrol cashflow tanpa dashboard yang rumit.</h2>
            </div>

            <div className="hero-side">
              <div className="hero-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={isMutating}
                  onClick={() => setActiveSection("transactions-form")}
                >
                  Tambah transaksi
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={isMutating}
                  onClick={() => setActiveSection("ocr")}
                >
                  Scan struk
                </button>
              </div>
            </div>
          </div>

          <div className="hero-metrics">
            <MetricCard label="Total saldo" value={formatCurrency(balance)} accent="teal" compact />
            <MetricCard label="Total income" value={formatCurrency(totalIncome)} accent="gold" compact />
            <MetricCard label="Total expense" value={formatCurrency(totalExpense)} accent="coral" compact />
            <MetricCard label="Transaksi aktif" value={`${transactions.length} item`} accent="navy" compact />
          </div>
        </section>

        {activeSection === "overview" && (
          <OverviewSection
            balance={balance}
            expenseBreakdown={expenseBreakdown}
            receiptPreview={receiptPreview}
            reportExpense={reportExpense}
            setActiveSection={setActiveSection}
            trend={trend}
          />
        )}

        {activeSection === "transactions-form" && (
          <TransactionsSection
            categories={categories}
            editingTransactionId={editingTransactionId}
            handleTransactionSubmit={handleTransactionSubmit}
            resetTransactionForm={resetTransactionForm}
            setActiveSection={setActiveSection}
            setTransactionDraft={setTransactionDraft}
            transactionDraft={transactionDraft}
          />
        )}

        {activeSection === "transactions-history" && (
          <TransactionHistorySection
            handlePrintHistory={handlePrintHistory}
            handleTransactionDelete={handleTransactionDelete}
            handleTransactionEdit={handleTransactionEdit}
            historyMonth={historyMonth}
            historyTransactions={filteredTransactions}
            monthlyExpenseTotal={monthlyExpenseTotal}
            monthlyIncomeTotal={monthlyIncomeTotal}
            printTransactions={monthlyTransactions}
            searchTerm={searchTerm}
            setHistoryMonth={setHistoryMonth}
            setSearchTerm={setSearchTerm}
          />
        )}

        {activeSection === "ocr" && (
          <OCRSection
            categories={categories}
            handleReceiptSave={handleReceiptSave}
            handleReceiptUpload={handleReceiptUpload}
            receiptDraft={receiptDraft}
            receiptPreview={receiptPreview}
            receiptStage={receiptStage}
            setReceiptDraft={setReceiptDraft}
            setReceiptStage={setReceiptStage}
          />
        )}

        {activeSection === "reports" && (
          <ReportsSection
            dailyDigest={telegramState.dailyDigest}
            expenseBreakdown={expenseBreakdown}
            monthlySummary={telegramState.monthlySummary}
            reportExpense={reportExpense}
            reportIncome={reportIncome}
            reportRange={reportRange}
            setReportRange={setReportRange}
          />
        )}

        {activeSection === "telegram" && (
          <TelegramSection
            dailyDigest={telegramState.dailyDigest}
            linkCode={telegramState.linkCode}
            linkedChat={telegramState.linkedChat}
            monthlySummary={telegramState.monthlySummary}
            onDisconnect={handleTelegramDisconnect}
            onRefreshCode={handleTelegramCodeRefresh}
            onToggleDailyDigest={() =>
              syncTelegramState({
                dailyDigest: !telegramState.dailyDigest,
                monthlySummary: telegramState.monthlySummary,
              })
            }
            onToggleMonthlySummary={() =>
              syncTelegramState({
                dailyDigest: telegramState.dailyDigest,
                monthlySummary: !telegramState.monthlySummary,
              })
            }
            telegramBotUsername={telegramState.botUsername}
            telegramConnected={telegramState.connected}
            telegramMessages={telegramState.messages}
          />
        )}

        {activeSection === "categories" && (
          <CategoriesSection
            categories={categories}
            categoryDraft={categoryDraft}
            editingCategoryId={editingCategoryId}
            handleCategoryDelete={handleCategoryDelete}
            handleCategoryEdit={handleCategoryEdit}
            handleCategorySubmit={handleCategorySubmit}
            resetCategoryForm={resetCategoryForm}
            setCategoryDraft={setCategoryDraft}
          />
        )}
      </main>
    </div>
  );
}

export default App;
