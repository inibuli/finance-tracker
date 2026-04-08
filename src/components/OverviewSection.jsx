import { formatCurrency } from "../utils";
import { SectionHeading } from "./common";

const pieColors = ["#da6c4b", "#d8904f", "#ebb578", "#7bcab8", "#2f978a"];

export default function OverviewSection({
  balance,
  expenseBreakdown,
  reportExpense,
  receiptPreview,
  trend,
  setActiveSection,
}) {
  const chartEntries = expenseBreakdown.slice(0, 5);
  const totalBreakdown = chartEntries.reduce((sum, entry) => sum + entry.amount, 0);

  const pieGradient = chartEntries.length
    ? `conic-gradient(${chartEntries
        .map((entry, index) => {
          const start =
            chartEntries.slice(0, index).reduce((sum, current) => sum + current.amount, 0) / totalBreakdown;
          const end = (chartEntries.slice(0, index + 1).reduce((sum, current) => sum + current.amount, 0) / totalBreakdown);

          return `${pieColors[index % pieColors.length]} ${start * 360}deg ${end * 360}deg`;
        })
        .join(", ")})`
    : "conic-gradient(#e8e4dc 0deg 360deg)";

  return (
    <section className="content-grid">
      <div className="panel large-panel">
        <SectionHeading eyebrow="Snapshot" title="Tren pemasukan vs pengeluaran" />

        <div className="trend-list">
          {trend.map((entry) => {
            const maxValue = Math.max(entry.income, entry.expense, 1);

            return (
              <div key={entry.label} className="trend-row">
                <div className="trend-meta">
                  <strong>{entry.label}</strong>
                  <span>{formatCurrency(entry.income - entry.expense)}</span>
                </div>
                <div className="bar-pair">
                  <div className="bar-track">
                    <span className="bar-fill income" style={{ width: `${(entry.income / maxValue) * 100}%` }} />
                  </div>
                  <div className="bar-track">
                    <span className="bar-fill expense" style={{ width: `${(entry.expense / maxValue) * 100}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel">
        <SectionHeading eyebrow="Priority" title="Ringkasan bulan berjalan" />

        <ul className="summary-list">
          <li>
            <span>Saldo bersih</span>
            <strong>{formatCurrency(balance)}</strong>
          </li>
          <li>
            <span>Expense bulan ini</span>
            <strong>{formatCurrency(reportExpense)}</strong>
          </li>
          <li>
            <span>Telegram command</span>
            <strong>3 pesan hari ini</strong>
          </li>
          <li>
            <span>Status OCR</span>
            <strong>{receiptPreview ? "1 struk siap simpan" : "Menunggu upload"}</strong>
          </li>
        </ul>
      </div>

      <div className="panel">
        <SectionHeading eyebrow="Quick Access" title="Aksi cepat" />

        <div className="quick-action-list">
          <button type="button" className="action-tile" onClick={() => setActiveSection("transactions-form")}>
            Buat transaksi manual
          </button>
          <button type="button" className="action-tile" onClick={() => setActiveSection("telegram")}>
            Hubungkan Telegram
          </button>
          <button type="button" className="action-tile" onClick={() => setActiveSection("reports")}>
            Buka laporan
          </button>
          <button type="button" className="action-tile" onClick={() => setActiveSection("categories")}>
            Atur kategori
          </button>
        </div>
      </div>

      <div className="panel">
        <SectionHeading eyebrow="Visual" title="Komposisi pengeluaran" />

        <div className="pie-layout">
          <div className="pie-chart" style={{ background: pieGradient }}>
            <div className="pie-hole">
              <span>Total</span>
              <strong>{formatCurrency(reportExpense)}</strong>
            </div>
          </div>

          <div className="pie-legend">
            {chartEntries.length ? (
              chartEntries.map((entry, index) => {
                const percentage = totalBreakdown ? Math.round((entry.amount / totalBreakdown) * 100) : 0;

                return (
                  <div key={entry.name} className="legend-row">
                    <div className="legend-label">
                      <span className="legend-dot" style={{ backgroundColor: pieColors[index % pieColors.length] }} />
                      <strong>{entry.name}</strong>
                    </div>
                    <div className="legend-value">
                      <span>{percentage}%</span>
                      <small>{formatCurrency(entry.amount)}</small>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="placeholder-box compact-placeholder">Belum ada data pengeluaran untuk divisualkan.</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
