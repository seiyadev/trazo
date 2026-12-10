import { TAG_FIELDS } from "@trazo/shared";

import { newId, writeBoardFields } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import type { Tag, TagId } from "@/lib/db/types";
import type { LabelColorValue } from "@/lib/labels/colors";
import { enqueue, stampFields, syncTables } from "@/lib/sync/local-writes";
import { tagToSync } from "@/lib/sync/records";

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 40);

export async function createTag(name: string, color: LabelColorValue): Promise<Tag | null> {
  const clean = cleanName(name);
  if (!clean) return null;
  return db.transaction("rw", [db.tags, ...syncTables()], async () => {
    const tag: Tag = { id: newId(), name: clean, color, createdAt: Date.now(), clocks: await stampFields(TAG_FIELDS) };
    await db.tags.add(tag);
    await enqueue("tag", tag.id);
    return tag;
  });
}

export async function updateTag(id: TagId, patch: { name?: string; color?: LabelColorValue }): Promise<void> {
  const changes: Partial<Pick<Tag, "name" | "color">> = {};
  if (patch.name !== undefined) {
    const clean = cleanName(patch.name);
    if (clean) changes.name = clean;
  }
  if (patch.color !== undefined) changes.color = patch.color;
  const fields = TAG_FIELDS.filter((field) => field in changes);
  if (fields.length === 0) return;
  await db.transaction("rw", [db.tags, ...syncTables()], async () => {
    const tag = await db.tags.get(id);
    if (!tag) return;
    const stamps = await stampFields(fields);
    await db.tags.update(id, { ...changes, clocks: { ...tag.clocks, ...stamps } });
    await enqueue("tag", id);
  });
}

/** Elimina la etiqueta en todos los lugares donde se usa. */
export async function deleteTag(id: TagId): Promise<void> {
  await db.transaction("rw", [db.tags, db.boards, ...syncTables()], async () => {
    const tag = await db.tags.get(id);
    for (const board of await db.boards.where("tagIds").equals(id).toArray()) {
      await writeBoardFields(board, ["tagIds"], { tagIds: board.tagIds.filter((tagId) => tagId !== id) });
    }
    await db.tags.delete(id);
    if (tag) await enqueue("tag", id, { deleted: true, snapshot: tagToSync(tag, true) });
  });
}
