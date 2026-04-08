import { useState } from "react";
import { SectionHeading } from "./common";

export default function TelegramSection({
  dailyDigest,
  linkCode,
  linkedChat,
  monthlySummary,
  onDisconnect,
  onRefreshCode,
  onToggleDailyDigest,
  onToggleMonthlySummary,
  telegramBotUsername,
  telegramConnected,
  telegramMessages,
}) {
  const [copyLabel, setCopyLabel] = useState("Salin kode");

  async function handleCopyCode() {
    if (!linkCode) {
      return;
    }

    try {
      await navigator.clipboard.writeText(linkCode);
      setCopyLabel("Tersalin");
      window.setTimeout(() => setCopyLabel("Salin kode"), 1800);
    } catch (_error) {
      setCopyLabel("Gagal salin");
      window.setTimeout(() => setCopyLabel("Salin kode"), 1800);
    }
  }

  return (
    <section className="content-grid">
      <div className="panel">
        <SectionHeading eyebrow="Integration" title="Telegram bot" />

        <div className="telegram-card">
          <div className="telegram-stack">
            <strong>{telegramConnected ? "Telegram terhubung" : "Hubungkan Telegram"}</strong>
            <div className="telegram-code-row">
              <span className="telegram-code">{linkCode || "Membuat kode..."}</span>
              <button type="button" className="secondary-button" onClick={handleCopyCode}>
                {copyLabel}
              </button>
            </div>
            <div className="telegram-meta">
              <span>1. Buka bot {telegramBotUsername ? `@${telegramBotUsername}` : "Telegram"}</span>
              <span>2. Kirim `/start {linkCode || "KODE"}`</span>
              {linkedChat ? <span>Chat aktif: {linkedChat}</span> : null}
            </div>
          </div>

          <div className="telegram-actions">
            <button type="button" className="secondary-button" onClick={onRefreshCode}>
              Kode baru
            </button>
            <button
              type="button"
              className={telegramConnected ? "primary-button danger-button" : "primary-button"}
              onClick={telegramConnected ? onDisconnect : handleCopyCode}
            >
              {telegramConnected ? "Putuskan koneksi" : "Salin & mulai"}
            </button>
          </div>
        </div>

        <div className="command-list">
          <div className="command-pill">/today</div>
          <div className="command-pill">/monthly</div>
          <div className="command-pill">makan 25000</div>
          <div className="command-pill">gaji 5000000</div>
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
        <SectionHeading eyebrow="Realtime Feed" title="Riwayat Telegram" />

        <div className="message-list">
          {telegramMessages.length ? (
            telegramMessages.map((message) => (
              <article key={message.id} className="message-card">
                <div className="message-copy">
                  <strong>{message.text}</strong>
                  <p>{message.status}</p>
                </div>
                <small>{message.time}</small>
              </article>
            ))
          ) : (
            <div className="placeholder-box compact-placeholder">
              Belum ada pesan Telegram masuk untuk workspace ini.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
