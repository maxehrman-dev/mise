"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>This page did not load</h1>
        <p className="lede">Mise could not reach your data just now. Your numbers and approvals are safe; nothing was changed.</p>
      </header>
      <div className="row"><button className="btn btn-primary" type="button" onClick={reset}>Load the page again</button></div>
    </div>
  );
}
