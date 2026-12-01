import type { Db } from "@/db/client";

// Every data source implements this. Square is first; QuickBooks, Toast and
// Shopify slot in here later without touching the findings engine.

export type ProviderId = "square" | "invoices_csv";

export interface ConnectorContext {
  db: Db;
  businessId: string;
  userId: string | null;
  now: Date;
}

export type ConnectStart =
  | { kind: "redirect"; url: string; state: string }
  | { kind: "ready" }; // no external step (for example CSV uploads)

export interface SyncResult {
  status: "succeeded" | "partial" | "failed" | "cancelled";
  counts: Record<string, number>;
  error?: string;
}

export interface ConnectorHealth {
  status: "connected" | "revoked" | "error" | "disconnected" | "not_connected";
  lastSyncedAt: Date | null;
  stale: boolean; // more than 48 hours old
  message: string | null;
}

export interface Connector {
  provider: ProviderId;
  label: string;
  connect(ctx: ConnectorContext): Promise<ConnectStart>;
  sync(ctx: ConnectorContext): Promise<SyncResult>;
  disconnect(ctx: ConnectorContext): Promise<void>;
  health(ctx: ConnectorContext): Promise<ConnectorHealth>;
}

export const STALE_AFTER_MS = 48 * 3600_000;
