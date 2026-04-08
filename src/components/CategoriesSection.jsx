import { SectionHeading } from "./common";

export default function CategoriesSection({
  categories,
  categoryDraft,
  editingCategoryId,
  handleCategoryDelete,
  handleCategoryEdit,
  handleCategorySubmit,
  resetCategoryForm,
  setCategoryDraft,
}) {
  return (
    <section className="content-grid">
      <div className="panel">
        <SectionHeading eyebrow="Kategori" title={editingCategoryId ? "Update kategori" : "Tambah kategori baru"} />

        <form className="stacked-form" onSubmit={handleCategorySubmit}>
          <label>
            Nama kategori
            <input
              value={categoryDraft.name}
              onChange={(event) => setCategoryDraft((current) => ({ ...current, name: event.target.value }))}
              placeholder="Contoh: Operasional"
              required
            />
          </label>

          <label>
            Tipe kategori
            <select
              value={categoryDraft.type}
              onChange={(event) => setCategoryDraft((current) => ({ ...current, type: event.target.value }))}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>

          <div className="button-row">
            <button type="submit" className="primary-button">
              {editingCategoryId ? "Update kategori" : "Simpan kategori"}
            </button>
            <button type="button" className="secondary-button" onClick={resetCategoryForm}>
              Reset
            </button>
          </div>
        </form>
      </div>

      <div className="panel large-panel">
        <SectionHeading eyebrow="Library" title="Daftar kategori aktif" />

        <div className="category-grid">
          {categories.map((category) => (
            <article key={category.id} className="category-card">
              <div className="category-content">
                <span className={category.type === "income" ? "pill income" : "pill expense"}>{category.type}</span>
                <strong>{category.name}</strong>
              </div>

              <div className="link-row category-actions">
                <button type="button" onClick={() => handleCategoryEdit(category)}>
                  Edit
                </button>
                <button type="button" onClick={() => handleCategoryDelete(category)}>
                  Hapus
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
