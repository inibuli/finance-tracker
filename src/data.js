export const initialReceiptDraft = {
  merchant: "",
  total: "",
  category: "",
  date: new Date().toISOString().slice(0, 10),
  note: "",
};

export const navigationItems = [
  { id: "overview", label: "Dashboard" },
  {
    id: "transactions",
    label: "Transaksi",
    children: [
      { id: "transactions-form", label: "Tambah transaksi" },
      { id: "transactions-history", label: "Riwayat transaksi" },
    ],
  },
  { id: "ocr", label: "OCR Struk" },
  { id: "reports", label: "Laporan" },
  { id: "telegram", label: "Telegram" },
  { id: "categories", label: "Kategori" },
];

export const emptyTransactionDraft = {
  amount: "",
  type: "expense",
  category: "",
  date: new Date().toISOString().slice(0, 10),
  note: "",
  source: "manual",
};

export const emptyCategoryDraft = {
  name: "",
  type: "expense",
};
