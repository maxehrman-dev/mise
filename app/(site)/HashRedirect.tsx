"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const MOVED: Record<string, string> = { "#how": "/how-it-works", "#plans": "/plans", "#pricing": "/plans", "#faq": "/questions", "#questions": "/questions", "#connects": "/connects" };

/** The site used to be one long page. A saved link to one of its sections opens the page it became. */
export function HashRedirect() {
  const router = useRouter();
  useEffect(() => {
    const to = MOVED[window.location.hash];
    if (to) router.replace(to);
  }, [router]);
  return null;
}
