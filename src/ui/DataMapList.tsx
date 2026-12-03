import { DATA_MAP, STATUS_LABEL, type DataArea } from "@/dataMap";

/** The data map as a grouped list: what each area answers and where it comes from today. */
export function DataMapList({ areas = DATA_MAP, detail = false }: { areas?: DataArea[]; detail?: boolean }) {
  return (
    <ul className="group" role="list">
      {areas.map((a) => {
        const now = a.sources.filter((s) => s.status !== "not_yet");
        const later = a.sources.filter((s) => s.status === "not_yet");
        return (
          <li key={a.id} className="group-row datamap-row">
            <div className="supply-main">
              <span className="strong">{a.title}</span>
              <span className="small">{a.answers}</span>
              {detail ? <span className="small muted">Without it: {a.without}</span> : null}
            </div>
            <div className="datamap-sources small">
              {now.map((s) => <span key={s.name} className="row"><span className={`status-dot ${s.status === "live" ? "status-ok" : "status-in"}`} aria-hidden="true" />{s.name}<span className="visually-hidden">: {STATUS_LABEL[s.status]}</span></span>)}
              {later.length ? <span className="muted">Not yet: {later.map((s) => (s.note ? `${s.name} (${s.note})` : s.name)).join(", ")}</span> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DataMapKey() {
  return (
    <p className="small muted row datamap-key">
      <span className="row"><span className="status-dot status-ok" aria-hidden="true" />{STATUS_LABEL.live}</span>
      <span className="row"><span className="status-dot status-in" aria-hidden="true" />{STATUS_LABEL.in_mise}</span>
    </p>
  );
}
