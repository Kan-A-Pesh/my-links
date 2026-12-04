import { eq } from 'drizzle-orm';
import { DEFAULT_BRAND_NAME } from '@my-links/shared';
import type { DB } from '../db/client';
import { settings } from '../db/schema';

const BRAND_NAME = 'brand_name';

export function getBrandName(db: DB): string {
  return (
    db.select({ value: settings.value }).from(settings).where(eq(settings.key, BRAND_NAME)).get()
      ?.value ?? DEFAULT_BRAND_NAME
  );
}

export function setBrandName(db: Pick<DB, 'insert'>, name: string): void {
  db.insert(settings)
    .values({ key: BRAND_NAME, value: name })
    .onConflictDoUpdate({ target: settings.key, set: { value: name } })
    .run();
}
