export function MetricCard({ label, value, accent, compact = false }) {
  return (
    <article className={`metric-card ${accent}${compact ? " compact" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

export function SectionHeading({ eyebrow, title, description }) {
  return (
    <header className="section-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
    </header>
  );
}
