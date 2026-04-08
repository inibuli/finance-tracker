import { formatCurrency, formatDate, formatMonthLabel } from "../utils";
import { SectionHeading } from "./common";

export default function TransactionHistorySection({
  handlePrintHistory,
  handleTransactionDelete,
  handleTransactionEdit,
  historyMonth,
  historyTransactions,
  monthlyExpenseTotal,
  monthlyIncomeTotal,
  printTransactions,
  searchTerm,
  setHistoryMonth,
  setSearchTerm,
}) {
  const netTotal = monthlyIncomeTotal - monthlyExpenseTotal;

  return (
    <section className="history-page print-surface">
      <div className="panel">
        <SectionHeading eyebrow="Riwayat" title="Riwayat transaksi" />

        <div className="history-toolbar screen-only">
          <label className="search-field">
            Cari transaksi
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Cari makanan, telegram, tagihan..."
            />
          </label>

          <label className="search-field">
            Bulan
            <input type="month" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)} />
          </label>

          <button type="button" className="primary-button print-button" onClick={handlePrintHistory}>
            Cetak bulanan
          </button>
        </div>

        <div className="print-header print-only">
          <p className="eyebrow">Finance Tracker</p>
          <h2>Riwayat transaksi bulanan</h2>
          <p>{formatMonthLabel(historyMonth)}</p>
        </div>

        <div className="history-summary">
          <article className="summary-chip">
            <span>Bulan aktif</span>
            <strong>{formatMonthLabel(historyMonth)}</strong>
          </article>
          <article className="summary-chip">
            <span>Total income</span>
            <strong>{formatCurrency(monthlyIncomeTotal)}</strong>
          </article>
          <article className="summary-chip">
            <span>Total expense</span>
            <strong>{formatCurrency(monthlyExpenseTotal)}</strong>
          </article>
          <article className="summary-chip">
            <span>Selisih</span>
            <strong>{formatCurrency(netTotal)}</strong>
          </article>
        </div>

        <div className="history-table-wrap">
          <table className="history-table screen-only">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Kategori</th>
                <th>Catatan</th>
                <th>Tipe</th>
                <th>Sumber</th>
                <th>Nominal</th>
                <th className="screen-only">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {historyTransactions.length ? (
                historyTransactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>{formatDate(transaction.date)}</td>
                    <td>{transaction.category}</td>
                    <td>{transaction.note}</td>
                    <td>
                      <span className={transaction.type === "income" ? "pill income" : "pill expense"}>
                        {transaction.type}
                      </span>
                    </td>
                    <td>{transaction.source}</td>
                    <td className="amount-cell">{formatCurrency(transaction.amount)}</td>
                    <td className="screen-only table-actions">
                      <div className="link-row">
                        <button type="button" onClick={() => handleTransactionEdit(transaction)}>
                          Edit
                        </button>
                        <button type="button" onClick={() => handleTransactionDelete(transaction.id)}>
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="empty-row">
                    Tidak ada transaksi pada bulan ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <table className="history-table print-only">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Kategori</th>
                <th>Catatan</th>
                <th>Tipe</th>
                <th>Sumber</th>
                <th>Nominal</th>
              </tr>
            </thead>
            <tbody>
              {printTransactions.length ? (
                printTransactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>{formatDate(transaction.date)}</td>
                    <td>{transaction.category}</td>
                    <td>{transaction.note}</td>
                    <td>{transaction.type}</td>
                    <td>{transaction.source}</td>
                    <td className="amount-cell">{formatCurrency(transaction.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="empty-row">
                    Tidak ada transaksi pada bulan ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
