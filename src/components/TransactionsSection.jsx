import { SectionHeading } from "./common";

export default function TransactionsSection({
  categories,
  editingTransactionId,
  handleTransactionSubmit,
  resetTransactionForm,
  setActiveSection,
  setTransactionDraft,
  transactionDraft,
}) {
  return (
    <section className="single-panel-page">
      <div className="panel">
        <SectionHeading eyebrow="Transaksi" title={editingTransactionId ? "Edit transaksi" : "Tambah transaksi baru"} />

        <div className="button-row section-actions">
          <button type="button" className="secondary-button" onClick={() => setActiveSection("transactions-history")}>
            Buka riwayat transaksi
          </button>
        </div>

        <form className="stacked-form" onSubmit={handleTransactionSubmit}>
          <label>
            Nominal
            <input
              type="number"
              min="0"
              value={transactionDraft.amount}
              onChange={(event) => setTransactionDraft((current) => ({ ...current, amount: event.target.value }))}
              placeholder="25000"
              required
            />
          </label>

          <div className="inline-fields">
            <label>
              Tipe
              <select
                value={transactionDraft.type}
                onChange={(event) =>
                  setTransactionDraft((current) => ({
                    ...current,
                    type: event.target.value,
                    category: categories.find((category) => category.type === event.target.value)?.name ?? current.category,
                  }))
                }
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>

            <label>
              Tanggal
              <input
                type="date"
                value={transactionDraft.date}
                onChange={(event) => setTransactionDraft((current) => ({ ...current, date: event.target.value }))}
              />
            </label>
          </div>

          <div className="inline-fields">
            <label>
              Kategori
              <select
                value={transactionDraft.category}
                onChange={(event) => setTransactionDraft((current) => ({ ...current, category: event.target.value }))}
              >
                {categories
                  .filter((category) => category.type === transactionDraft.type)
                  .map((category) => (
                    <option key={category.id} value={category.name}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </label>

            <label>
              Sumber
              <select
                value={transactionDraft.source}
                onChange={(event) => setTransactionDraft((current) => ({ ...current, source: event.target.value }))}
              >
                <option value="manual">Manual</option>
                <option value="telegram">Telegram</option>
                <option value="ocr">OCR</option>
              </select>
            </label>
          </div>

          <label>
            Catatan
            <textarea
              rows="4"
              value={transactionDraft.note}
              onChange={(event) => setTransactionDraft((current) => ({ ...current, note: event.target.value }))}
              placeholder="Contoh: makan siang tim"
            />
          </label>

          <div className="button-row">
            <button type="submit" className="primary-button">
              {editingTransactionId ? "Update transaksi" : "Simpan transaksi"}
            </button>
            <button type="button" className="secondary-button" onClick={resetTransactionForm}>
              Reset
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
