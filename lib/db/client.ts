import { PrismaPg } from "@prisma/adapter-pg";
import type { ITXClientDenyList } from "@prisma/client/runtime/client";
import { Pool } from "pg";

import { getDatabaseUrl } from "@/lib/db/database-url";
import { PrismaClient } from "@/lib/generated/prisma/client";

function createPrismaClient() {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
  });
  pool.on("error", (error) => {
    console.error("Unexpected error on idle Postgres client", error);
  });
  const adapter = new PrismaPg(pool, {
    disposeExternalPool: true,
  });

  // The empty `$extends` adds no behaviour. It is here for its types: the bare
  // client types query arguments with `SelectSubset`, which only rejects
  // unknown top-level keys, so a misspelled or dropped column nested inside
  // `where`, `data`, `select`, `include` or `orderBy` type-checks whenever a
  // valid field sits beside it. The extended client types the same arguments
  // with `Exact`, which rejects unknown keys at every depth. Do not remove it.
  return new PrismaClient({ adapter }).$extends({});
}

const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createPrismaClient>;
};

export const prisma = (globalForPrisma.prisma ??= createPrismaClient());

/**
 * The client handed to an interactive `prisma.$transaction` callback. Type
 * transaction helpers with this, not `Prisma.TransactionClient`: that one is
 * the bare client, which does not reject unknown nested fields.
 */
export type TransactionClient = Omit<typeof prisma, ITXClientDenyList>;
