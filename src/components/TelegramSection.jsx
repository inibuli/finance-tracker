import { SectionHeading } from "./common";

export default function TelegramSection({
  dailyDigest,
  monthlySummary,
  onToggleConnected,
  onToggleDailyDigest,
  onToggleMonthlySummary,
  telegramConnected,
  telegramMessages,
}) {
  return (
    <section className="content-grid">
      <div className="panel">
        <SectionHeading eyebrow="Integration" title="Telegram bot untuk input super cepat" />

        <div className="telegram-card">
          <div>
            <strong>{telegramConnected ? "Telegram connected" : "Telegram belum terhubung"}</strong>
            <p>Hubungkan akun lalu kirim transaksi seperti chat biasa.</p>
          </div>

          <button type="button" className="primary-button" onClick={onToggleConnected}>
            {telegramConnected ? "Putuskan koneksi" : "Hubungkan sekarang"}
          </button>
        </div>

        <div className="command-list">
          <div className="command-pill">makan 25000</div>
          <div className="command-pill">gaji 5000000</div>
          <div className="command-pill">parkir 5000</div>
        </div>

        <div className="toggle-list">
          <label className="toggle-row">
            <span>Notifikasi harian</span>
            <input type="checkbox" checked={dailyDigest} onChange={onToggleDailyDigest} />
          </label>

          <label className="toggle-row">
            <span>Laporan bulanan</span>
            <input type="checkbox" checked={monthlySummary} onChange={onToggleMonthlySummary} />
          </label>
        </div>
      </div>

      <div className="panel large-panel">
        <SectionHeading eyebrow="Realtime Feed" title="Contoh parsing pesan" />

        <div className="message-list">
          {telegramMessages.map((message) => (
            <article key={message.id} className="message-card">
              <div>
                <strong>{message.text}</strong>
                <p>{message.status}</p>
              </div>
              <small>{message.time}</small>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
