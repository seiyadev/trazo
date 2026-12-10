import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle } from "../src/db/database.js";

describe("database", () => {
  let database: DatabaseHandle | undefined;

  afterEach(async () => {
    await database?.close();
  });

  it("creates the better-auth tables and migrates idempotently", async () => {
    database = await openDatabase("pglite:memory");
    await database.migrate();
    await database.migrate();
    const result = await database.db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    );
    const tables = (result as unknown as { rows: { table_name: string }[] }).rows.map((row) => row.table_name);
    expect(tables).toEqual(expect.arrayContaining(["account", "passkey", "session", "user", "verification"]));
  });
});
