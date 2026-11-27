/**
 * How a caught error is logged: its message, never the whole object. SDK
 * errors (AWS, DocuSign, Stripe) can carry request details, headers included,
 * that do not belong in logs.
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
