const WRITE_ATTEMPTS = 3;

/**
 * Postgres aborts a serializable transaction that conflicts with another one
 * (P2034), and two inserts can collide on a unique index (P2002). Both mean
 * "try again from a fresh read".
 */
function isRetryableWriteConflict(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "P2034" || code === "P2002";
}

/**
 * Runs a serializable write, retrying a few times when it loses to a
 * concurrent transaction, before the error is surfaced. `write` must be the
 * whole transaction, so each attempt starts from a fresh read.
 */
export async function retryWriteConflict<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt >= WRITE_ATTEMPTS || !isRetryableWriteConflict(error)) throw error;
    }
  }
}
