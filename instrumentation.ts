// Runs once when a server starts: open the sandbox before anyone asks for it.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { warmSandbox } = await import("@/db/sandbox");
  void warmSandbox().catch(() => undefined); // a failed warm-up is retried by the first request
}
