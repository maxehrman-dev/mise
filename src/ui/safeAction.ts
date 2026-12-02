// Server actions can fail before reaching the server (offline, timeout). The owner
// must always see what happened and that nothing was saved, never a silent reset.
export const NETWORK_ERROR = "Mise could not reach the server. Nothing was saved. Check your connection and try again.";

export async function safeAction<T>(run: () => Promise<T>, fallback: (message: string) => T): Promise<T> {
  try {
    return await run();
  } catch {
    return fallback(NETWORK_ERROR);
  }
}
