import { newId } from "@/lib/db/boards";
import { db } from "@/lib/db/schema";
import type { Tag, TagId } from "@/lib/db/types";
import type { LabelColorValue } from "@/lib/labels/colors";

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 40);

export async function createTag(name: string, color: LabelColorValue): Promise<Tag | null> {
  const clean = cleanName(name);
  if (!clean) return null;
  const tag: Tag = { id: newId(), name: clean, color, createdAt: Date.now() };
  await db.tags.add(tag);
  return tag;
}

export async function updateTag(id: TagId, patch: { name?: string; color?: LabelColorValue }): Promise<void> {
  const changes: Partial<Tag> = {};
  if (patch.name !== undefined) {
    const clean = cleanName(patch.name);
    if (clean) changes.name = clean;
  }
  if (patch.color !== undefined) changes.color = patch.color;
  await db.tags.update(id, changes);
}

/** Elimina la etiqueta en todos los lugares donde se usa. */
export async function deleteTag(id: TagId): Promise<void> {
  await db.transaction("rw", db.tags, db.boards, async () => {
    await db.boards
      .where("tagIds")
      .equals(id)
      .modify((board) => {
        board.tagIds = board.tagIds.filter((tagId) => tagId !== id);
      });
    await db.tags.delete(id);
  });
}
