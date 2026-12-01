import "server-only";
import { SquareClient, SquareEnvironment } from "square";
import type { SquarePort } from "./sync";
import type { SqCatalogObject, SqCustomer, SqOrder, SqTeamMember, SqTimecard } from "./mapping";

export function squareClient(token: string, environment: "sandbox" | "production") {
  return new SquareClient({ token, environment: environment === "production" ? SquareEnvironment.Production : SquareEnvironment.Sandbox });
}

/** The live SquarePort, backed by the official SDK. */
export function squarePort(client: SquareClient): SquarePort {
  return {
    async locations() {
      return ((await client.locations.list()).locations ?? []) as Array<{ id?: string; name?: string }>;
    },
    async catalog(cursor) {
      const page = await client.catalog.list({ cursor, types: "ITEM,CATEGORY" });
      return { items: page.data as unknown as SqCatalogObject[], cursor: (page.response as { cursor?: string }).cursor };
    },
    async customers(cursor) {
      const page = await client.customers.list({ cursor, limit: 100 });
      return { items: page.data as unknown as SqCustomer[], cursor: (page.response as { cursor?: string }).cursor };
    },
    async teamMembers(cursor) {
      const r = await client.teamMembers.search({ cursor, limit: 100 });
      return { items: (r.teamMembers ?? []) as unknown as SqTeamMember[], cursor: r.cursor };
    },
    async timecards(since, cursor) {
      const r = await client.labor.searchTimecards({ cursor, limit: 200, query: { filter: { start: { startAt: since.toISOString() } } } });
      return { items: (r.timecards ?? []) as unknown as SqTimecard[], cursor: r.cursor };
    },
    async orders(locationIds, since, cursor) {
      const r = await client.orders.search({
        locationIds, cursor, limit: 500,
        query: {
          filter: { stateFilter: { states: ["COMPLETED", "CANCELED"] }, dateTimeFilter: { updatedAt: { startAt: since.toISOString() } } },
          sort: { sortField: "UPDATED_AT", sortOrder: "ASC" },
        },
      });
      return { items: (r.orders ?? []) as unknown as SqOrder[], cursor: r.cursor };
    },
  };
}
