let allowlist: Set<string> | undefined;

/**
 * Whether the email is on the comma-separated `ADMIN_EMAILS` allowlist,
 * ignoring case and surrounding whitespace. The list is parsed once: the env
 * var cannot change at runtime.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  allowlist ??= new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
  return !!email && allowlist.has(email.trim().toLowerCase());
}
