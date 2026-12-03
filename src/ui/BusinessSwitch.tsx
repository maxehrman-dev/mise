import { switchBusinessAction } from "@/actions/business";
import { vertical, type BusinessKind } from "@/verticals";

/** One button per other business. Two sample businesses today, so no menu to open. */
export function BusinessSwitch({ current, businesses }: { current: string; businesses: Array<{ id: string; name: string; kind: BusinessKind }> }) {
  const others = businesses.filter((b) => b.id !== current);
  if (!others.length) return null;
  return (
    <div className="switch">
      {others.map((b) => (
        <form key={b.id} action={switchBusinessAction}>
          <input type="hidden" name="businessId" value={b.id} />
          <button type="submit" className="btn-link switch-btn">
            <span className="switch-name">Switch to {b.name}</span>
            <span className="small muted">{vertical(b.kind).label}</span>
          </button>
        </form>
      ))}
    </div>
  );
}
