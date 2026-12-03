import { and, between, count, desc, eq, gte, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { StatsBreakdown, StatsReport, StatsSummary } from '@my-links/shared';
import type { DB } from '../db/client';
import { domains, events, links } from '../db/schema';
import { dayOf } from '../lib/request';

export interface EventInput {
  linkId: number;
  buttonId?: number | null;
  type: 'visit' | 'click' | 'blocked';
  country: string | null;
  referer: string | null;
  device: string;
  isBot: boolean;
}

export function recordEvent(db: DB, now: number, e: EventInput): void {
  try {
    db.insert(events)
      .values({
        linkId: e.linkId,
        buttonId: e.buttonId ?? null,
        type: e.type,
        ts: now,
        day: dayOf(now),
        country: e.country,
        referer: e.referer,
        device: e.device,
        isBot: e.isBot,
      })
      .run();
  } catch (err) {
    // Analytics must never break a redirect.
    console.error('[stats] failed to record event', err);
  }
}

const MAX_RANGE_DAYS = 400;

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return out;
  for (let t = start; t <= end && out.length < MAX_RANGE_DAYS; t += 86_400_000) out.push(dayOf(t));
  return out;
}

export function summary(db: DB, now: number, hideBots: boolean): StatsSummary {
  const monthStart = `${dayOf(now).slice(0, 7)}-01`;
  const bot = hideBots ? eq(events.isBot, false) : undefined;
  const activeLinks =
    db.select({ n: count() }).from(links).where(eq(links.enabled, true)).get()?.n ?? 0;
  const visitsMonth =
    db
      .select({ n: count() })
      .from(events)
      .where(and(eq(events.type, 'visit'), gte(events.day, monthStart), bot))
      .get()?.n ?? 0;
  const visitsTotal =
    db
      .select({ n: count() })
      .from(events)
      .where(and(eq(events.type, 'visit'), bot))
      .get()?.n ?? 0;
  const blockedMonth =
    db
      .select({ n: count() })
      .from(events)
      .where(and(eq(events.type, 'blocked'), gte(events.day, monthStart)))
      .get()?.n ?? 0;
  return { activeLinks, visitsMonth, visitsTotal, blockedMonth };
}

export interface ReportQuery {
  from: string;
  to: string;
  linkId?: number;
  groupId?: number;
  hideBots: boolean;
}

export function report(db: DB, q: ReportQuery): StatsReport {
  const days = daysBetween(q.from, q.to);
  const to = days[days.length - 1] ?? q.to;
  const scope: (SQL | undefined)[] = [
    between(events.day, q.from, to),
    q.linkId ? eq(events.linkId, q.linkId) : undefined,
    q.groupId ? eq(links.groupId, q.groupId) : undefined,
  ];
  // Blocked attempts are bots by definition: the toggle hides bots from visits/clicks only.
  const humans = q.hideBots ? sql`(${events.type} = 'blocked' or ${events.isBot} = 0)` : undefined;
  const where = and(...scope, humans);

  const perDay = db
    .select({ day: events.day, type: events.type, n: count() })
    .from(events)
    .innerJoin(links, eq(links.id, events.linkId))
    .where(where)
    .groupBy(events.day, events.type)
    .all();
  const byDay = new Map(days.map((d) => [d, { day: d, visits: 0, clicks: 0, blocked: 0 }]));
  for (const r of perDay) {
    const p = byDay.get(r.day);
    if (!p) continue;
    if (r.type === 'visit') p.visits = r.n;
    else if (r.type === 'click') p.clicks = r.n;
    else p.blocked = r.n;
  }
  const series = [...byDay.values()];

  const perLinkRows = db
    .select({
      linkId: events.linkId,
      slug: links.slug,
      title: links.title,
      hostname: domains.hostname,
      type: events.type,
      n: count(),
    })
    .from(events)
    .innerJoin(links, eq(links.id, events.linkId))
    .innerJoin(domains, eq(domains.id, links.domainId))
    .where(where)
    .groupBy(events.linkId, events.type)
    .all();
  const perLinkMap = new Map<number, StatsReport['perLink'][number]>();
  for (const r of perLinkRows) {
    const entry = perLinkMap.get(r.linkId) ?? {
      linkId: r.linkId,
      label: r.title || `${r.hostname}/${r.slug}`,
      visits: 0,
      clicks: 0,
      blocked: 0,
    };
    if (r.type === 'visit') entry.visits = r.n;
    else if (r.type === 'click') entry.clicks = r.n;
    else entry.blocked = r.n;
    perLinkMap.set(r.linkId, entry);
  }
  const perLink = [...perLinkMap.values()].sort((a, b) => b.visits - a.visits);

  const visitWhere = and(where, eq(events.type, 'visit'));
  const top = (
    col: typeof events.country | typeof events.referer | typeof events.device,
    limit: number,
  ): StatsBreakdown[] =>
    db
      .select({ key: col, count: count() })
      .from(events)
      .innerJoin(links, eq(links.id, events.linkId))
      .where(and(visitWhere, isNotNull(col)))
      .groupBy(col)
      .orderBy(desc(count()))
      .limit(limit)
      .all()
      .map((r) => ({ key: r.key ?? '', count: r.count }));

  const totals = series.reduce(
    (acc, p) => ({
      visits: acc.visits + p.visits,
      clicks: acc.clicks + p.clicks,
      blocked: acc.blocked + p.blocked,
    }),
    { visits: 0, clicks: 0, blocked: 0 },
  );

  return {
    series,
    perLink,
    countries: top(events.country, 10),
    referers: top(events.referer, 10),
    devices: top(events.device, 10),
    totals,
  };
}
