import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  landingSchema,
  SOCIAL_NETWORKS,
  utmSchema,
  type Button,
  type Link,
  type LinkInputParsed,
  type Social,
  type SocialNetwork,
} from '@my-links/shared';
import { z } from 'zod';
import type { Deps } from '../context';
import type { DB } from '../db/client';
import { buttons, domains, groups, links, socials } from '../db/schema';
import { httpError } from '../lib/errors';
import { hashPassword } from '../lib/password';

type LinkRow = typeof links.$inferSelect;
type ButtonRow = typeof buttons.$inferSelect;
type SocialRow = typeof socials.$inferSelect;

const paramsSchema = z.array(z.object({ key: z.string(), value: z.string() }));

function safeJson<T>(raw: string, schema: z.ZodType<T>, fallback: T): T {
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Stored geo filter countries. Single decoder for the editor and the public routes:
 * valid ISO codes are kept, anything else is dropped (and an unreadable value means none).
 */
export function decodeCountries(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c))
      : [];
  } catch {
    return [];
  }
}

export function parseLanding(raw: string) {
  return safeJson(raw, landingSchema, landingSchema.parse({}));
}

export function toButton(b: ButtonRow): Button {
  return {
    id: b.id,
    label: b.label,
    url: b.url,
    thumbnail: b.thumbnail,
    visible: b.visible,
    protected: b.protected,
    utm: safeJson(b.utm, utmSchema, utmSchema.parse({})),
    params: safeJson(b.params, paramsSchema, []),
    position: b.position,
  };
}

function isSocialNetwork(v: string): v is SocialNetwork {
  return (SOCIAL_NETWORKS as readonly string[]).includes(v);
}

export function toSocial(s: SocialRow): Social {
  return {
    id: s.id,
    network: isSocialNetwork(s.network) ? s.network : 'website',
    url: s.url,
    protected: s.protected,
    position: s.position,
  };
}

export function serializeLink(
  row: LinkRow,
  hostname: string,
  buttonRows: ButtonRow[],
  socialRows: SocialRow[],
): Link {
  return {
    id: row.id,
    domainId: row.domainId,
    hostname,
    slug: row.slug,
    type: row.type,
    title: row.title,
    note: row.note,
    enabled: row.enabled,
    groupId: row.groupId,
    position: row.position,
    protected: row.protected,
    targetUrl: row.targetUrl,
    geoMode: row.geoMode,
    geoCountries: decodeCountries(row.geoCountries),
    geoFallbackUrl: row.geoFallbackUrl,
    hasPassword: !!row.passwordHash,
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    metaImage: row.metaImage,
    landing: parseLanding(row.landing),
    buttons: buttonRows.map(toButton),
    socials: socialRows.map(toSocial),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listLinks(db: DB): Link[] {
  const rows = db
    .select({ link: links, hostname: domains.hostname })
    .from(links)
    .innerJoin(domains, eq(domains.id, links.domainId))
    .orderBy(asc(links.position), asc(links.id))
    .all();
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.link.id);
  const allButtons = db
    .select()
    .from(buttons)
    .where(inArray(buttons.linkId, ids))
    .orderBy(asc(buttons.position))
    .all();
  const allSocials = db
    .select()
    .from(socials)
    .where(inArray(socials.linkId, ids))
    .orderBy(asc(socials.position))
    .all();
  return rows.map((r) =>
    serializeLink(
      r.link,
      r.hostname,
      allButtons.filter((b) => b.linkId === r.link.id),
      allSocials.filter((s) => s.linkId === r.link.id),
    ),
  );
}

export function getLink(db: DB, id: number): Link | null {
  const row = db
    .select({ link: links, hostname: domains.hostname })
    .from(links)
    .innerJoin(domains, eq(domains.id, links.domainId))
    .where(eq(links.id, id))
    .get();
  if (!row) return null;
  const b = db
    .select()
    .from(buttons)
    .where(eq(buttons.linkId, id))
    .orderBy(asc(buttons.position))
    .all();
  const s = db
    .select()
    .from(socials)
    .where(eq(socials.linkId, id))
    .orderBy(asc(socials.position))
    .all();
  return serializeLink(row.link, row.hostname, b, s);
}

/** Creates or updates a link and its buttons/socials atomically. */
export async function saveLink(
  deps: Deps,
  input: LinkInputParsed,
  id: number | null,
): Promise<Link> {
  const { db } = deps;
  if (!db.select({ id: domains.id }).from(domains).where(eq(domains.id, input.domainId)).get()) {
    throw httpError(400, 'Domaine inconnu');
  }
  if (
    input.groupId !== null &&
    !db.select({ id: groups.id }).from(groups).where(eq(groups.id, input.groupId)).get()
  ) {
    throw httpError(400, 'Groupe inconnu');
  }

  // Hash outside the (synchronous) transaction.
  let passwordHash: string | null | undefined;
  if (input.password === null) passwordHash = null;
  else if (typeof input.password === 'string') passwordHash = await hashPassword(input.password);

  const values = {
    domainId: input.domainId,
    slug: input.slug,
    type: input.type,
    title: input.title,
    note: input.note,
    enabled: input.enabled,
    groupId: input.groupId,
    protected: input.protected,
    targetUrl: input.type === 'direct' ? input.targetUrl : null,
    geoMode: input.geoMode,
    geoCountries: JSON.stringify(input.geoCountries),
    geoFallbackUrl: input.geoFallbackUrl,
    metaTitle: input.metaTitle,
    metaDescription: input.metaDescription,
    metaImage: input.metaImage,
    landing: JSON.stringify(input.landing),
    updatedAt: deps.now(),
    ...(passwordHash !== undefined ? { passwordHash } : {}),
  };

  const linkId = db.transaction((tx) => {
    // Checked inside the write transaction (synchronous, so no other save can interleave):
    // the password hash above awaited, and another save may have claimed the slug meanwhile.
    const clash = tx
      .select({ id: links.id })
      .from(links)
      .where(
        and(
          eq(links.domainId, input.domainId),
          eq(links.slug, input.slug),
          id === null ? undefined : ne(links.id, id),
        ),
      )
      .get();
    if (clash) throw httpError(409, 'Ce slug est déjà utilisé sur ce domaine');
    let lid: number;
    if (id === null) {
      const position =
        tx
          .select({ max: sql<number>`coalesce(max(${links.position}), -1)` })
          .from(links)
          .get()?.max ?? -1;
      lid = tx
        .insert(links)
        .values({ ...values, position: position + 1 })
        .returning({ id: links.id })
        .get().id;
    } else {
      const res = tx.update(links).set(values).where(eq(links.id, id)).run();
      if (res.changes === 0) throw httpError(404, 'Lien introuvable');
      lid = id;
    }

    // Children: keep ids of existing rows (stats reference buttons), drop the missing ones.
    const existingButtons = new Set(
      tx
        .select({ id: buttons.id })
        .from(buttons)
        .where(eq(buttons.linkId, lid))
        .all()
        .map((b) => b.id),
    );
    const keptButtons = new Set<number>();
    input.buttons.forEach((b, position) => {
      const v = {
        label: b.label,
        url: b.url,
        thumbnail: b.thumbnail,
        visible: b.visible,
        protected: b.protected,
        utm: JSON.stringify(b.utm),
        params: JSON.stringify(b.params),
        position,
      };
      if (b.id !== undefined && existingButtons.has(b.id) && !keptButtons.has(b.id)) {
        tx.update(buttons).set(v).where(eq(buttons.id, b.id)).run();
        keptButtons.add(b.id);
      } else {
        tx.insert(buttons)
          .values({ ...v, linkId: lid })
          .run();
      }
    });
    const dropButtons = [...existingButtons].filter((bid) => !keptButtons.has(bid));
    if (dropButtons.length) tx.delete(buttons).where(inArray(buttons.id, dropButtons)).run();

    const existingSocials = new Set(
      tx
        .select({ id: socials.id })
        .from(socials)
        .where(eq(socials.linkId, lid))
        .all()
        .map((s) => s.id),
    );
    const keptSocials = new Set<number>();
    input.socials.forEach((s, position) => {
      const v = { network: s.network, url: s.url, protected: s.protected, position };
      if (s.id !== undefined && existingSocials.has(s.id) && !keptSocials.has(s.id)) {
        tx.update(socials).set(v).where(eq(socials.id, s.id)).run();
        keptSocials.add(s.id);
      } else {
        tx.insert(socials)
          .values({ ...v, linkId: lid })
          .run();
      }
    });
    const dropSocials = [...existingSocials].filter((sid) => !keptSocials.has(sid));
    if (dropSocials.length) tx.delete(socials).where(inArray(socials.id, dropSocials)).run();
    return lid;
  });

  const saved = getLink(db, linkId);
  if (!saved) throw httpError(404, 'Lien introuvable');
  return saved;
}
