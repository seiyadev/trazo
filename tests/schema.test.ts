import { describe, expect, it } from "vitest";

import { createDb } from "@/lib/db/schema";

describe("schema", () => {
  it("opens v1 with every table", async () => {
    const db = createDb(`schema-${crypto.randomUUID()}`);
    await db.open();
    expect(db.verno).toBe(1);
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ["boards", "files", "folders", "meta", "scenes", "tags", "thumbnails"].sort(),
    );
    db.close();
  });
});
