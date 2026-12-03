import "server-only";
import type { Session } from "@/auth/session";
import { getBrief } from "@/brief/service";
import { dropsView } from "./drops";
import { inventoryView } from "./inventory";

/** Drops and inventory for the open business, from the same cached dataset as the brief. */
export async function getCollectibles(session: Session) {
  const brief = await getBrief(session);
  return { brief, drops: dropsView(brief.ds, brief.end), inventory: inventoryView(brief.ds, brief.end) };
}
