export function Notice({ tone = 'info', title, details = [] }) {
  if (!title) {
    return null;
  }

  return (
    <div className={`notice notice-${tone}`} role="status">
      <strong>{title}</strong>
      {details.length > 0 ? (
        <ul className="notice-list">
          {details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
