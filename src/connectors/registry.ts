import "server-only";
import { squareConnector, connectionHealth } from "./square/connector";
import type { Connector } from "./types";

// Supplier invoices are uploaded as CSV files; "connecting" just enables uploads.
export const invoicesConnector: Connector = {
  provider: "invoices_csv",
  label: "Supplier invoices",
  async connect() { return { kind: "ready" }; },
  async sync() { return { status: "succeeded", counts: {} }; }, // data arrives by upload
  async disconnect(ctx) {
    await ctx.db.query(`update connections set status = 'disconnected', updated_at = now() where business_id = $1 and provider = 'invoices_csv'`, [ctx.businessId]);
  },
  health: (ctx) => connectionHealth(ctx, "invoices_csv"),
};

// QuickBooks, Toast and Shopify implement Connector here when they are built.
export const connectors = { square: squareConnector, invoices_csv: invoicesConnector } as const;
