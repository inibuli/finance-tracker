import { formatCurrency } from "../utils";
import { SectionHeading } from "./common";

export default function ReportsSection({
  dailyDigest,
  expenseBreakdown,
  monthlySummary,
  reportExpense,
  reportIncome,
  reportRange,
  setReportRange,
}) {
  return (
    <section className="content-grid">
      <div className="panel large-panel">
        <SectionHeading eyebrow="Reports" title="Laporan harian, mingguan, dan bulanan" />

        <div className="segmented-control">
          <button type="button" className={reportRange === "daily" ? "segment active" : "segment"} onClick={() => setReportRange("daily")}>
            Harian
          </button>
          <button type="button" className={reportRange === "weekly" ? "segment active" : "segment"} onClick={() => setReportRange("weekly")}>
            Mingguan
          </button>
          <button type="button" className={reportRange === "monthly" ? "segment active" : "segment"} onClick={() => setReportRange("monthly")}>
            Bulanan
          </button>
        </div>

        <div className="report-grid">
          <div className="report-metric">
            <span>Income</span>
            <strong>{formatCurrency(reportIncome)}</strong>
          </div>
          <div className="report-metric">
            <span>Expense</span>
            <strong>{formatCurrency(reportExpense)}</strong>
          </div>
          <div className="report-metric">
            <span>Selisih</span>
            <strong>{formatCurrency(reportIncome - reportExpense)}</strong>
          </div>
        </div>

        <div className="breakdown-list report-breakdown">
          {expenseBreakdown.length ? (
            expenseBreakdown.map((entry) => (
              <div key={entry.name} className="breakdown-row">
                <div className="trend-meta">
                  <strong>{entry.name}</strong>
                  <span>{formatCurrency(entry.amount)}</span>
                </div>
                <div className="bar-track wide">
                  <span className="bar-fill expense" style={{ width: `${(entry.amount / expenseBreakdown[0].amount) * 100}%` }} />
                </div>
              </div>
            ))
          ) : (
            <div className="placeholder-box">Belum ada expense pada periode ini.</div>
          )}
        </div>
      </div>

      <div className="panel">
        <SectionHeading eyebrow="Delivery" title="Distribusi laporan" />

        <ul className="summary-list">
          <li>
            <span>Daily summary</span>
            <strong>{dailyDigest ? "Aktif" : "Nonaktif"}</strong>
          </li>
          <li>
            <span>Monthly report</span>
            <strong>{monthlySummary ? "Aktif" : "Nonaktif"}</strong>
          </li>
          <li>
            <span>Format export</span>
            <strong>JSON-ready</strong>
          </li>
        </ul>
      </div>
    </section>
  );
}
