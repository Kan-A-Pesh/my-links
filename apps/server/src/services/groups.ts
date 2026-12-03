import { sql } from 'drizzle-orm';
import type { DB } from '../db/client';
import { groups } from '../db/schema';

/** Appends a group after the existing ones (REST and MCP share this rule). */
export function createGroup(db: DB, name: string) {
  return db.transaction((tx) => {
    const max =
      tx
        .select({ max: sql<number>`coalesce(max(${groups.position}), -1)` })
        .from(groups)
        .get()?.max ?? -1;
    return tx
      .insert(groups)
      .values({ name, position: max + 1 })
      .returning()
      .get();
  });
}
