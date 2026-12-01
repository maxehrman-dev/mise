import "server-only";
import { randomBytes } from "node:crypto";

// Square OAuth code flow (the only auth Mise uses for Square in product code).

export const SQUARE_SCOPES = ["MERCHANT_PROFILE_READ", "ORDERS_READ", "ITEMS_READ", "CUSTOMERS_READ", "EMPLOYEES_READ", "TIMECARDS_READ"];

export function squareBaseUrl(environment: "sandbox" | "production") {
  return environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
}

export function newOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

export function authorizeUrl(opts: { appId: string; environment: "sandbox" | "production"; state: string; redirectUri: string }): string {
  const u = new URL("/oauth2/authorize", squareBaseUrl(opts.environment));
  u.searchParams.set("client_id", opts.appId);
  u.searchParams.set("scope", SQUARE_SCOPES.join(" "));
  u.searchParams.set("state", opts.state);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  if (opts.environment === "production") u.searchParams.set("session", "false");
  return u.toString();
}

/** Refresh when fewer than 7 days remain (Square access tokens last 30 days). */
export function needsRefresh(expiresAt: Date | null, now: Date): boolean {
  return !expiresAt || expiresAt.getTime() - now.getTime() < 7 * 86_400_000;
}
