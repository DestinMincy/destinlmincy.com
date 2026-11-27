import { Prisma } from "@/lib/generated/prisma/client";

/**
 * True for a Prisma known-request error with this code: P2002 (unique
 * violation), P2003 (foreign key violation), P2025 (record not found).
 *
 * Only the code is checked. Prisma 7 with the pg driver adapter reports the
 * violated constraint under `meta.driverAdapterError.cause.constraint`, not
 * `meta.target`, so callers are written so each write can hit one constraint.
 */
export function isPrismaError(
  error: unknown,
  code: "P2002" | "P2003" | "P2025",
): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
