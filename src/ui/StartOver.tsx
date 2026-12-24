"use client";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { startOverAction } from "../../app/(app)/undo-actions";

function Submit() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-link undo" disabled={pending}>{pending ? "Starting over..." : "Start over"}</button>;
}

/** Sandbox only: drops this visitor's changes and shows the samples as they began. */
export function StartOver() {
  const path = usePathname();
  return <form action={startOverAction}><input type="hidden" name="next" value={path} /><Submit /></form>;
}
