import assert from "node:assert/strict";
import test from "node:test";

import { requireLocalDatabaseUrl } from "@/prisma/local-database";

/** The seed scripts delete rows, so the guard must not be talked past. */

test("accepts a database on this machine", () => {
  const url = requireLocalDatabaseUrl("postgresql://127.0.0.1:5434/app", "seed");
  assert.equal(url.pathname, "/app");
  assert.doesNotThrow(() => requireLocalDatabaseUrl("postgresql://localhost/app?sslmode=disable", "seed"));
});

test("refuses a remote host", () => {
  assert.throws(() => requireLocalDatabaseUrl("postgresql://db.example.com/app", "seed"), /refusing/);
});

test("refuses a local URL whose query string points the driver elsewhere", () => {
  for (const query of ["host=prod-db.example.com", "hostaddr=10.0.0.5", "port=6543", "user=admin", "password=x"]) {
    assert.throws(
      () => requireLocalDatabaseUrl(`postgresql://localhost/app?${query}`, "seed"),
      /query parameter/,
      query,
    );
  }
});

test("refuses a missing or malformed URL", () => {
  assert.throws(() => requireLocalDatabaseUrl(undefined, "seed"), /missing or not a URL/);
  assert.throws(() => requireLocalDatabaseUrl("not a url", "seed"), /missing or not a URL/);
});
