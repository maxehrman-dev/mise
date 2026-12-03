"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BUSINESS_COOKIE, getSession } from "@/auth/session";

/** Opens another business the user belongs to. The id is checked against memberships, never trusted. */
export async function switchBusinessAction(form: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = String(form.get("businessId") ?? "");
  if (!session.businesses.some((b) => b.id === id)) redirect("/week");
  (await cookies()).set(BUSINESS_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180 });
  redirect("/week");
}
