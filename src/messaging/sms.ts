import "server-only";
import { env } from "@/env";

// Text messages. Stubbed (recorded, never sent) in demo mode or when Twilio is not
// configured. Real US business texting needs A2P 10DLC registration first.

export type SendResult = { status: "stubbed" } | { status: "sent"; id: string } | { status: "failed"; error: string };

export async function sendSms(to: string, body: string): Promise<SendResult> {
  const e = env();
  if (e.features.sms === "stub") return { status: "stubbed" };
  try {
    const { default: twilio } = await import("twilio");
    const client = twilio(e.TWILIO_ACCOUNT_SID!, e.TWILIO_AUTH_TOKEN!);
    const msg = await client.messages.create({ to, from: e.TWILIO_FROM_NUMBER!, body });
    return { status: "sent", id: msg.sid };
  } catch (err) {
    return { status: "failed", error: err instanceof Error ? err.message.slice(0, 200) : "send failed" };
  }
}
