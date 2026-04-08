import { SectionHeading } from "./common";

export default function OCRSection({
  categories,
  handleReceiptSave,
  handleReceiptUpload,
  receiptDraft,
  receiptPreview,
  receiptStage,
  setReceiptDraft,
  setReceiptStage,
}) {
  return (
    <section className="content-grid">
      <div className="panel">
        <SectionHeading eyebrow="OCR Flow" title="Upload struk dan konfirmasi hasil ekstraksi" />

        <div className="step-list">
          {["Upload image", "OCR processing", "Extract data", "User confirmation", "Save transaction"].map(
            (step, index) => (
              <div key={step} className={index + 1 <= receiptStage ? "step-chip active" : "step-chip"}>
                <span>{index + 1}</span>
                {step}
              </div>
            ),
          )}
        </div>

        <label className="upload-box">
          <input type="file" accept="image/*" onChange={handleReceiptUpload} />
          <span>Tarik foto struk ke sini atau pilih file</span>
          <small>Gunakan kamera HP atau upload file PNG/JPG.</small>
        </label>

        <div className="receipt-preview">
          {receiptPreview ? (
            <img src={receiptPreview} alt="Receipt preview" />
          ) : (
            <div className="placeholder-box">Preview struk akan muncul di sini.</div>
          )}
        </div>
      </div>

      <div className="panel">
        <SectionHeading eyebrow="Confirmation" title="Data hasil ekstraksi" />

        <div className="stacked-form">
          <label>
            Merchant
            <input
              value={receiptDraft.merchant}
              onChange={(event) => setReceiptDraft((current) => ({ ...current, merchant: event.target.value }))}
            />
          </label>

          <div className="inline-fields">
            <label>
              Total
              <input
                type="number"
                min="0"
                value={receiptDraft.total}
                onChange={(event) => setReceiptDraft((current) => ({ ...current, total: event.target.value }))}
              />
            </label>

            <label>
              Tanggal
              <input
                type="date"
                value={receiptDraft.date}
                onChange={(event) => setReceiptDraft((current) => ({ ...current, date: event.target.value }))}
              />
            </label>
          </div>

          <label>
            Kategori
            <select
              value={receiptDraft.category}
              onChange={(event) => setReceiptDraft((current) => ({ ...current, category: event.target.value }))}
            >
              {categories
                .filter((category) => category.type === "expense")
                .map((category) => (
                  <option key={category.id} value={category.name}>
                    {category.name}
                  </option>
                ))}
            </select>
          </label>

          <label>
            Catatan
            <textarea
              rows="4"
              value={receiptDraft.note}
              onChange={(event) => setReceiptDraft((current) => ({ ...current, note: event.target.value }))}
            />
          </label>

          <div className="button-row">
            <button type="button" className="primary-button" onClick={handleReceiptSave}>
              Simpan sebagai transaksi
            </button>
            <button type="button" className="secondary-button" onClick={() => setReceiptStage(3)}>
              Ulang proses
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
