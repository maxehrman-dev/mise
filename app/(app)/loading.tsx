export default function Loading() {
  return (
    <div className="stack-lg" aria-busy="true">
      <div className="page-head">
        <div className="skeleton skeleton-title" />
        <p className="muted">Loading your numbers...</p>
      </div>
      <div className="card skeleton-card" />
      <div className="card skeleton-card" />
    </div>
  );
}
