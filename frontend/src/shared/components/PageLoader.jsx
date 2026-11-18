export function PageLoader({ label = 'Loading', compact = false }) {
  return (
    <div
      className={`loader-card${compact ? ' loader-card-compact' : ''}`}
      aria-live="polite"
      aria-label={label}
    >
      <div className="loader-orbit">
        <span />
        <span />
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}
