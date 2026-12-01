import "server-only";
import { z } from "zod";

// Every env var is validated here at startup. Required variables fail loudly
// with their names; optional services (Twilio, Resend) switch their feature off.

const bool = z
  .enum(["true", "false", "1", "0", "on", "off", ""])
  .optional()
  .transform((v) => v === "true" || v === "1" || v === "on");

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const schema = z.object({
  DEMO_MODE: bool,
  DATA_BACKEND: z.enum(["supabase", "pglite"]).optional().default("supabase"),
  APP_URL: z.string().url().optional().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: optional,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  SUPABASE_DB_URL: optional,
  SQUARE_APP_ID: optional,
  SQUARE_APP_SECRET: optional,
  SQUARE_ENVIRONMENT: z.enum(["sandbox", "production"]).optional().default("sandbox"),
  SQUARE_WEBHOOK_SIGNATURE_KEY: optional,
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: optional,
  AI_EXPLANATIONS: z.enum(["on", "off"]).optional().default("on"),
  TOKEN_ENCRYPTION_KEY: optional,
  CRON_SECRET: optional,
  TWILIO_ACCOUNT_SID: optional,
  TWILIO_AUTH_TOKEN: optional,
  TWILIO_FROM_NUMBER: optional,
  RESEND_API_KEY: optional,
  BRIEF_FROM_EMAIL: optional,
});

export type Env = z.infer<typeof schema> & {
  features: {
    square: boolean;
    ai: boolean;
    sms: "live" | "stub";
    email: boolean;
  };
};

export class EnvError extends Error {
  constructor(public readonly missing: string[], detail?: string) {
    super(
      detail ??
        `Mise cannot start. Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. See .env.example.`,
    );
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  // On Vercel, fall back to the project's production URL when APP_URL is not set.
  const vercelUrl = source.VERCEL_PROJECT_PRODUCTION_URL ? `https://${source.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;
  const parsed = schema.safeParse({ ...source, APP_URL: source.APP_URL || vercelUrl });
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => i.path.join("."));
    throw new EnvError(names, `Mise cannot start. Invalid environment variable(s): ${names.join(", ")}.`);
  }
  const e = parsed.data;

  if (e.DATA_BACKEND === "pglite" && !e.DEMO_MODE) {
    throw new EnvError(["DATA_BACKEND"], "Mise cannot start. DATA_BACKEND=pglite is only allowed with DEMO_MODE=true.");
  }

  const missing: string[] = [];
  const need = (name: keyof typeof e) => {
    if (!e[name]) missing.push(name);
  };
  if (e.DATA_BACKEND === "supabase") {
    // The five required services must all be configured outside local sample mode.
    need("NEXT_PUBLIC_SUPABASE_URL");
    need("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    need("SUPABASE_SERVICE_ROLE_KEY");
    need("SUPABASE_DB_URL");
    need("SQUARE_APP_ID");
    need("SQUARE_APP_SECRET");
    need("SQUARE_WEBHOOK_SIGNATURE_KEY");
    need("ANTHROPIC_API_KEY");
    need("TOKEN_ENCRYPTION_KEY");
    need("CRON_SECRET");
  }
  if (missing.length) throw new EnvError(missing);

  if (e.TOKEN_ENCRYPTION_KEY && Buffer.from(e.TOKEN_ENCRYPTION_KEY, "base64").length !== 32) {
    throw new EnvError(["TOKEN_ENCRYPTION_KEY"], "Mise cannot start. TOKEN_ENCRYPTION_KEY must be 32 bytes, base64 encoded.");
  }

  const twilioReady = Boolean(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM_NUMBER);
  return {
    ...e,
    features: {
      square: Boolean(e.SQUARE_APP_ID && e.SQUARE_APP_SECRET && e.TOKEN_ENCRYPTION_KEY),
      ai: Boolean(e.ANTHROPIC_API_KEY) && e.AI_EXPLANATIONS === "on",
      sms: twilioReady && !e.DEMO_MODE ? "live" : "stub",
      email: Boolean(e.RESEND_API_KEY && e.BRIEF_FROM_EMAIL),
    },
  };
}

let cached: Env | undefined;
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
