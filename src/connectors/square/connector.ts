import "server-only";
import { env } from "@/env";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { log } from "@/lib/log";
import type { Connector, ConnectorContext, ConnectorHealth } from "../types";
import { STALE_AFTER_MS } from "../types";
import { squareClient, squarePort } from "./client";
import { authorizeUrl, needsRefresh, newOAuthState } from "./oauth";
import { syncSquare } from "./sync";

export function squareRedirectUri() {
  return new URL("/api/connect/square/callback", env().APP_URL).toString();
}

/** Exchange the OAuth code and store encrypted tokens. Called by the callback route. */
export async function completeSquareOAuth(ctx: ConnectorContext, code: string) {
  const e = env();
  const client = squareClient("", e.SQUARE_ENVIRONMENT);
  const tok = await client.oAuth.obtainToken({
    clientId: e.SQUARE_APP_ID!, clientSecret: e.SQUARE_APP_SECRET!, code, grantType: "authorization_code", redirectUri: squareRedirectUri(),
  });
  const access = tok.accessToken;
  const merchantId = tok.merchantId;
  if (!access || !merchantId) throw new Error("Square did not return a token");
  await ctx.db.tx(async (sql) => {
    const [conn] = await sql.query<{ id: string }>(
      `insert into connections(business_id, provider, status, external_merchant_id, scopes, last_error, updated_at)
       values ($1,'square','connected',$2,$3,null,now())
       on conflict (business_id, provider) do update set status = 'connected', external_merchant_id = excluded.external_merchant_id,
         scopes = excluded.scopes, last_error = null, updated_at = now()
       returning id`,
      [ctx.businessId, merchantId, ["MERCHANT_PROFILE_READ", "ORDERS_READ", "ITEMS_READ", "CUSTOMERS_READ", "EMPLOYEES_READ", "TIMECARDS_READ"]]);
    await sql.query(
      `insert into connection_secrets(connection_id, business_id, access_token_enc, refresh_token_enc, expires_at, updated_at)
       values ($1,$2,$3,$4,$5,now())
       on conflict (connection_id) do update set access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc,
         expires_at = excluded.expires_at, updated_at = now()`,
      [conn!.id, ctx.businessId, encryptSecret(access, e.TOKEN_ENCRYPTION_KEY!),
        tok.refreshToken ? encryptSecret(tok.refreshToken, e.TOKEN_ENCRYPTION_KEY!) : null, tok.expiresAt ? new Date(tok.expiresAt) : null]);
    await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event, details) values ($1,'user',$2,'square.connected',$3)`,
      [ctx.businessId, ctx.userId, JSON.stringify({ merchant_id: merchantId })]);
  });
}

async function accessToken(ctx: ConnectorContext, connectionId: string): Promise<string | null> {
  const e = env();
  const [s] = await ctx.db.query<{ access_token_enc: string; refresh_token_enc: string | null; expires_at: Date | null }>(
    `select access_token_enc, refresh_token_enc, expires_at from connection_secrets where connection_id = $1`, [connectionId]);
  if (!s) return null;
  if (s.refresh_token_enc && needsRefresh(s.expires_at, ctx.now)) {
    const client = squareClient("", e.SQUARE_ENVIRONMENT);
    const tok = await client.oAuth.obtainToken({
      clientId: e.SQUARE_APP_ID!, clientSecret: e.SQUARE_APP_SECRET!, grantType: "refresh_token",
      refreshToken: decryptSecret(s.refresh_token_enc, e.TOKEN_ENCRYPTION_KEY!),
    });
    if (tok.accessToken) {
      await ctx.db.query(`update connection_secrets set access_token_enc = $2, expires_at = $3, updated_at = now() where connection_id = $1`,
        [connectionId, encryptSecret(tok.accessToken, e.TOKEN_ENCRYPTION_KEY!), tok.expiresAt ? new Date(tok.expiresAt) : null]);
      return tok.accessToken;
    }
  }
  return decryptSecret(s.access_token_enc, e.TOKEN_ENCRYPTION_KEY!);
}

export const squareConnector: Connector = {
  provider: "square",
  label: "Square",
  async connect() {
    const e = env();
    const state = newOAuthState();
    return { kind: "redirect", state, url: authorizeUrl({ appId: e.SQUARE_APP_ID!, environment: e.SQUARE_ENVIRONMENT, state, redirectUri: squareRedirectUri() }) };
  },
  async sync(ctx) {
    const [conn] = await ctx.db.query<{ id: string; status: string }>(`select id, status from connections where business_id = $1 and provider = 'square'`, [ctx.businessId]);
    if (!conn || conn.status !== "connected") return { status: "cancelled", counts: {}, error: "Square is not connected." };
    const token = await accessToken(ctx, conn.id);
    if (!token) return { status: "failed", counts: {}, error: "Square needs to be connected again." };
    return syncSquare(ctx.db, { businessId: ctx.businessId, connectionId: conn.id, port: squarePort(squareClient(token, env().SQUARE_ENVIRONMENT)), now: ctx.now });
  },
  async disconnect(ctx) {
    const e = env();
    const [conn] = await ctx.db.query<{ id: string }>(`select id from connections where business_id = $1 and provider = 'square'`, [ctx.businessId]);
    if (!conn) return;
    const token = await accessToken(ctx, conn.id).catch(() => null);
    if (token && e.SQUARE_APP_ID && e.SQUARE_APP_SECRET) {
      await squareClient("", e.SQUARE_ENVIRONMENT).oAuth
        .revokeToken({ clientId: e.SQUARE_APP_ID, accessToken: token }, { headers: { Authorization: `Client ${e.SQUARE_APP_SECRET}` } })
        .catch((err: unknown) => log.warn("square.revoke_failed", { error: err instanceof Error ? err.message : String(err) }));
    }
    await ctx.db.tx(async (sql) => {
      await sql.query(`update connections set status = 'disconnected', updated_at = now() where id = $1`, [conn.id]);
      await sql.query(`delete from connection_secrets where connection_id = $1`, [conn.id]);
      await sql.query(`insert into audit_log(business_id, actor_kind, actor_id, event) values ($1,'user',$2,'square.disconnected')`, [ctx.businessId, ctx.userId]);
    });
  },
  health: (ctx) => connectionHealth(ctx, "square"),
};

export async function connectionHealth(ctx: ConnectorContext, provider: "square" | "invoices_csv"): Promise<ConnectorHealth> {
  const [c] = await ctx.db.query<{ status: ConnectorHealth["status"]; last_synced_at: Date | null; last_error: string | null }>(
    `select status, last_synced_at, last_error from connections where business_id = $1 and provider = $2`, [ctx.businessId, provider]);
  if (!c) return { status: "not_connected", lastSyncedAt: null, stale: false, message: null };
  const stale = c.status === "connected" && (!c.last_synced_at || ctx.now.getTime() - c.last_synced_at.getTime() > STALE_AFTER_MS);
  return { status: c.status, lastSyncedAt: c.last_synced_at, stale, message: c.last_error };
}
