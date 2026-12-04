import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie } from 'hono/cookie';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Deps } from '../context';
import { buttons, domains, links, socials } from '../db/schema';
import { randomToken, sha256, signToken, verifyToken } from '../lib/crypto';
import { verifyPassword } from '../lib/password';
import { RateLimiter } from '../lib/rate-limit';
import { clientIp, requestHost } from '../lib/request';
import { detectBot, detectDevice, refererHost } from '../lib/ua';
import {
  contentSecurityPolicy,
  landingPage,
  messagePage,
  passwordPage,
  verifyPage,
  type Meta,
  type Protection,
} from '../public/render';
import { decodeCountries, parseLanding, toButton, toSocial } from '../services/links';
import { recordEvent } from '../services/stats';

type LinkRow = typeof links.$inferSelect;
type DomainRow = typeof domains.$inferSelect;

const tooLarge = (c: Context) => c.text('Requête trop volumineuse', 413);

/**
 * Absolute, canonical redirect target, or null. Applied to every stored destination at
 * redirect time too, so values saved before canonicalization cannot resolve relative to
 * the link host.
 */
export function canonicalRedirect(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:'
      ? u.href
      : null;
  } catch {
    return null;
  }
}

const CLICK_TOKEN_TTL_MS = 10 * 60 * 1000;
const PASSWORD_COOKIE_TTL_MS = 12 * 3600 * 1000;

const revealSchema = z.object({
  linkId: z.number().int().positive(),
  token: z.string().min(1).max(4096),
});

const clickPayloadSchema = z.object({
  k: z.enum(['b', 's', 'l']),
  id: z.number().int().positive(),
  l: z.number().int().positive(),
  /** Hostname on which Turnstile was passed. */
  h: z.string(),
  /** Fingerprint of the destination the grant was issued for. */
  v: z.string(),
  exp: z.number(),
});

/** Destination of a button with its UTM and free parameters applied. */
export function buildButtonUrl(
  url: string,
  utm: Record<string, string>,
  params: { key: string; value: string }[],
): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.protocol === 'mailto:') return url;
  for (const [k, v] of Object.entries(utm)) if (v) u.searchParams.set(`utm_${k}`, v);
  for (const p of params) u.searchParams.set(p.key, p.value);
  return u.toString();
}

export function geoAllowed(row: LinkRow, country: string | null): boolean {
  if (row.geoMode === 'off') return true;
  const list = decodeCountries(row.geoCountries);
  const listed = country !== null && list.includes(country);
  return row.geoMode === 'allow' ? listed : !listed;
}

export function publicRoutes(deps: Deps) {
  const { db, config } = deps;
  const app = new Hono();
  const passwordLimiter = new RateLimiter(10, 15 * 60_000, deps.now);
  const revealLimiter = new RateLimiter(30, 60_000, deps.now);

  const pwCookieName = (linkId: number) => `ml_pw_${linkId}`;
  const pwFingerprint = (row: LinkRow) => sha256(row.passwordHash ?? '').slice(0, 16);

  function passwordOk(c: Context, row: LinkRow): boolean {
    if (!row.passwordHash) return true;
    const raw = getCookie(c, pwCookieName(row.id));
    if (!raw) return false;
    const p = verifyToken(config.appSecret, 'pw', raw) as {
      l?: unknown;
      h?: unknown;
      exp?: unknown;
    } | null;
    return (
      !!p &&
      p.l === row.id &&
      p.h === pwFingerprint(row) &&
      typeof p.exp === 'number' &&
      p.exp > deps.now()
    );
  }

  function visitor(c: Context) {
    const ua = c.req.header('user-agent');
    const ip = clientIp(c, config.trustProxy);
    return {
      ip,
      country: deps.geo(ip),
      referer: refererHost(c.req.header('referer')),
      device: detectDevice(ua),
      isBot: detectBot(ua),
    };
  }

  function track(
    c: Context,
    linkId: number,
    type: 'visit' | 'click' | 'blocked',
    buttonId: number | null = null,
  ) {
    const v = visitor(c);
    recordEvent(db, deps.now(), {
      linkId,
      buttonId,
      type,
      country: v.country,
      referer: v.referer,
      device: v.device,
      isBot: v.isBot,
    });
  }

  function domainFor(c: Context): DomainRow | undefined {
    return db
      .select()
      .from(domains)
      .where(eq(domains.hostname, requestHost(c)))
      .get();
  }

  function findLink(domain: DomainRow, slug: string): LinkRow | undefined {
    return db
      .select()
      .from(links)
      .where(and(eq(links.domainId, domain.id), eq(links.slug, slug), eq(links.enabled, true)))
      .get();
  }

  /** Link by id, only if it belongs to the requested host and is enabled. */
  function linkOnHost(c: Context, id: number): LinkRow | undefined {
    const domain = domainFor(c);
    if (!domain) return undefined;
    return db
      .select()
      .from(links)
      .where(and(eq(links.id, id), eq(links.domainId, domain.id), eq(links.enabled, true)))
      .get();
  }

  function noStore(c: Context) {
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('X-Content-Type-Options', 'nosniff');
  }

  function htmlPage(
    c: Context,
    nonce: string,
    body: ReturnType<typeof messagePage>,
    status: 200 | 403 | 404 | 503 = 200,
  ) {
    noStore(c);
    c.header('Content-Security-Policy', contentSecurityPolicy(nonce));
    return c.html(body, status);
  }

  /** Redirect to a stored destination, canonicalized; an unusable value is a dead link. */
  function go(c: Context, url: string) {
    // Redirects depend on the visitor (geo, password, protection state): never cacheable.
    noStore(c);
    const target = canonicalRedirect(url);
    if (!target) {
      return htmlPage(
        c,
        randomToken(12),
        messagePage('Lien introuvable', 'Ce lien n’existe pas ou n’est plus actif.'),
        404,
      );
    }
    return c.redirect(target, 302);
  }

  function notFound(c: Context, domain: DomainRow | undefined) {
    if (domain?.notFoundRedirect) return go(c, domain.notFoundRedirect);
    return htmlPage(
      c,
      randomToken(12),
      messagePage('Lien introuvable', 'Ce lien n’existe pas ou n’est plus actif.'),
      404,
    );
  }

  function absolute(c: Context, path: string | null): string | null {
    if (!path) return null;
    return path.startsWith('/') ? `https://${requestHost(c)}${path}` : path;
  }

  function meta(c: Context, row: LinkRow): Meta {
    const landing = parseLanding(row.landing);
    return {
      title: row.metaTitle || landing.name || `${requestHost(c)}/${row.slug}`,
      description: row.metaDescription || landing.bio.slice(0, 200),
      image: absolute(c, row.metaImage ?? landing.avatar),
      url: `https://${requestHost(c)}/${row.slug}`,
    };
  }

  /**
   * Current destination of a protected item, or null when it no longer exists, is hidden or
   * is not protected anymore. Grants are bound to its fingerprint, so editing the item
   * invalidates grants issued for the previous destination.
   */
  type Target = { url: string; buttonId: number | null };
  type ButtonRow = typeof buttons.$inferSelect;
  type SocialRow = typeof socials.$inferSelect;

  // Current destination of a protected item, or null when it is gone, hidden or public.
  // Issuance (reveal) and redemption (/_c) share these, so both apply the same rules.
  const directTarget = (row: LinkRow): Target | null =>
    row.type === 'direct' && row.protected && row.targetUrl
      ? { url: row.targetUrl, buttonId: null }
      : null;
  const buttonTarget = (b: ButtonRow | undefined): Target | null => {
    if (!b || !b.visible || !b.protected) return null;
    const btn = toButton(b);
    return { url: buildButtonUrl(btn.url, btn.utm, btn.params), buttonId: b.id };
  };
  const socialTarget = (so: SocialRow | undefined): Target | null =>
    so?.protected ? { url: so.url, buttonId: null } : null;

  const fingerprint = (url: string) => sha256(url).slice(0, 16);

  /**
   * Grant for one item, bound to the destination fingerprint and to the hostname that
   * passed Turnstile: editing the item or moving the link to another domain voids it.
   */
  function clickToken(c: Context, row: LinkRow, k: 'b' | 's' | 'l', id: number, target: Target) {
    const payload = {
      k,
      id,
      l: row.id,
      h: requestHost(c),
      v: fingerprint(target.url),
      exp: deps.now() + CLICK_TOKEN_TTL_MS,
    };
    return `/_c/${signToken(config.appSecret, 'click', payload)}`;
  }

  /** Geo + password gates shared by every public entry point. Returns a response when blocked. */
  function gate(c: Context, row: LinkRow): Response | Promise<Response> | null {
    const v = visitor(c);
    if (!geoAllowed(row, v.country)) {
      if (row.geoFallbackUrl) return go(c, row.geoFallbackUrl);
      return htmlPage(
        c,
        randomToken(12),
        messagePage('Indisponible', 'Ce contenu n’est pas disponible dans votre pays.'),
        403,
      );
    }
    if (!passwordOk(c, row)) {
      return htmlPage(
        c,
        randomToken(12),
        passwordPage({ meta: meta(c, row), error: null, action: `/${row.slug}` }),
      );
    }
    return null;
  }

  /* ---------------- reveal (Turnstile) ---------------- */
  app.post('/_reveal', bodyLimit({ maxSize: 8 * 1024, onError: tooLarge }), async (c) => {
    noStore(c);
    const ip = clientIp(c, config.trustProxy) ?? 'unknown';
    if (!revealLimiter.hit(ip)) return c.json({ error: 'Trop de requêtes' }, 429);
    const parsed = revealSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Requête invalide' }, 400);
    const row = linkOnHost(c, parsed.data.linkId);
    if (!row) return c.json({ error: 'Introuvable' }, 404);
    if (!geoAllowed(row, deps.geo(ip === 'unknown' ? null : ip)) || !passwordOk(c, row)) {
      return c.json({ error: 'Accès refusé' }, 403);
    }
    if (!deps.turnstile) {
      // Fail closed: without Turnstile keys, protected destinations stay hidden.
      return c.json({ error: 'Protection non configurée' }, 503);
    }
    const result = await deps.turnstile(parsed.data.token, ip === 'unknown' ? null : ip);
    // The token must have been solved on this very domain, for this very link and mode
    // (the page passes them as cData/action), so a token earned elsewhere cannot unlock it.
    // Cloudflare's test keys echo neither, hence the test-mode exception.
    const contextOk =
      config.turnstile?.testMode ||
      (result.hostname === requestHost(c) &&
        result.cdata === String(row.id) &&
        result.action === (row.type === 'direct' ? 'direct' : 'landing'));
    if (!result.success || !contextOk) {
      track(c, row.id, 'blocked');
      return c.json({ error: 'Vérification échouée' }, 403);
    }

    if (row.type === 'direct') {
      const target = directTarget(row);
      if (!target) return c.json({ error: 'Introuvable' }, 404);
      return c.json({ href: clickToken(c, row, 'l', row.id, target) });
    }
    const items = [
      ...db
        .select()
        .from(buttons)
        .where(
          and(eq(buttons.linkId, row.id), eq(buttons.protected, true), eq(buttons.visible, true)),
        )
        .orderBy(asc(buttons.position))
        .all()
        .flatMap((b) => {
          const target = buttonTarget(b);
          return target ? [{ ref: `b${b.id}`, href: clickToken(c, row, 'b', b.id, target) }] : [];
        }),
      ...db
        .select()
        .from(socials)
        .where(and(eq(socials.linkId, row.id), eq(socials.protected, true)))
        .orderBy(asc(socials.position))
        .all()
        .flatMap((so) => {
          const target = socialTarget(so);
          return target ? [{ ref: `s${so.id}`, href: clickToken(c, row, 's', so.id, target) }] : [];
        }),
    ];
    return c.json({ items });
  });

  /* ---------------- signed click (protected items) ---------------- */
  app.get('/_c/:token', (c) => {
    noStore(c);
    const raw = verifyToken(config.appSecret, 'click', c.req.param('token'));
    const parsed = clickPayloadSchema.safeParse(raw);
    const denied = () =>
      htmlPage(
        c,
        randomToken(12),
        messagePage('Vérification requise', 'Ce lien a expiré. Revenez à la page et réessayez.'),
        403,
      );
    // Fail closed: if Turnstile was switched off, grants issued earlier stop working too.
    if (!deps.turnstile) return denied();
    if (!parsed.success) return denied();
    const p = parsed.data;
    const row = linkOnHost(c, p.l);
    if (!row) return denied();
    if (p.exp < deps.now()) {
      track(c, row.id, 'blocked');
      return denied();
    }
    if (!geoAllowed(row, visitor(c).country) || !passwordOk(c, row)) return denied();

    if (p.h !== requestHost(c)) return denied();
    const target =
      p.k === 'l'
        ? row.id === p.id
          ? directTarget(row)
          : null
        : p.k === 'b'
          ? buttonTarget(
              db
                .select()
                .from(buttons)
                .where(and(eq(buttons.id, p.id), eq(buttons.linkId, row.id)))
                .get(),
            )
          : socialTarget(
              db
                .select()
                .from(socials)
                .where(and(eq(socials.id, p.id), eq(socials.linkId, row.id)))
                .get(),
            );
    // Buttons and socials only exist on landing pages: converting a landing page to a
    // direct link retires them, even though the rows are kept for a switch back.
    if (p.k !== 'l' && row.type !== 'landing') return denied();
    if (!target || fingerprint(target.url) !== p.v) return denied();
    track(c, row.id, 'click', target.buttonId);
    return go(c, target.url);
  });

  /* ---------------- public (unprotected) items ---------------- */
  app.get('/_b/:id', (c) => {
    noStore(c);
    const id = Number(c.req.param('id'));
    const b = Number.isSafeInteger(id)
      ? db.select().from(buttons).where(eq(buttons.id, id)).get()
      : undefined;
    // A protected button is never reachable through its public route.
    const row = b && b.visible && !b.protected ? linkOnHost(c, b.linkId) : undefined;
    if (!b || !row || row.type !== 'landing') return notFound(c, domainFor(c));
    const blocked = gate(c, row);
    if (blocked) return blocked;
    const btn = toButton(b);
    track(c, row.id, 'click', b.id);
    return go(c, buildButtonUrl(btn.url, btn.utm, btn.params));
  });

  app.get('/_s/:id', (c) => {
    noStore(c);
    const id = Number(c.req.param('id'));
    const s = Number.isSafeInteger(id)
      ? db.select().from(socials).where(eq(socials.id, id)).get()
      : undefined;
    const row = s && !s.protected ? linkOnHost(c, s.linkId) : undefined;
    if (!s || !row || row.type !== 'landing') return notFound(c, domainFor(c));
    const blocked = gate(c, row);
    if (blocked) return blocked;
    track(c, row.id, 'click');
    return go(c, s.url);
  });

  /* ---------------- domain root ---------------- */
  app.get('/', (c) => {
    const domain = domainFor(c);
    if (!domain) return c.text('Domaine inconnu', 404);
    if (domain.rootRedirect) return go(c, domain.rootRedirect);
    return notFound(c, domain);
  });

  /* ---------------- password form ---------------- */
  app.post('/:slug', bodyLimit({ maxSize: 4 * 1024, onError: tooLarge }), async (c) => {
    const domain = domainFor(c);
    const row = domain ? findLink(domain, c.req.param('slug')) : undefined;
    if (!row || !row.passwordHash) return notFound(c, domain);
    const ip = clientIp(c, config.trustProxy) ?? 'unknown';
    const key = `${ip}:${row.id}`;
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const password = typeof form.password === 'string' ? form.password.slice(0, 200) : '';
    const page = (error: string) =>
      htmlPage(
        c,
        randomToken(12),
        passwordPage({ meta: meta(c, row), error, action: `/${row.slug}` }),
        403,
      );
    // Counted before the slow hash check so parallel submissions cannot bypass the limit.
    if (!passwordLimiter.hit(key)) return page('Trop de tentatives, réessayez dans 15 minutes.');
    if (!(await verifyPassword(row.passwordHash, password))) {
      return page('Mot de passe incorrect.');
    }
    passwordLimiter.reset(key);
    setCookie(
      c,
      pwCookieName(row.id),
      signToken(config.appSecret, 'pw', {
        l: row.id,
        h: pwFingerprint(row),
        exp: deps.now() + PASSWORD_COOKIE_TTL_MS,
      }),
      {
        httpOnly: true,
        secure: config.production,
        sameSite: 'Lax',
        path: '/',
        maxAge: PASSWORD_COOKIE_TTL_MS / 1000,
      },
    );
    noStore(c);
    return c.redirect(`/${row.slug}`, 303);
  });

  /* ---------------- link ---------------- */
  app.get('/:slug', (c) => {
    const domain = domainFor(c);
    if (!domain) return c.text('Domaine inconnu', 404);
    const row = findLink(domain, c.req.param('slug'));
    if (!row) return notFound(c, domain);
    const blocked = gate(c, row);
    if (blocked) return blocked;

    const v = visitor(c);
    track(c, row.id, 'visit');
    const nonce = randomToken(12);
    const protection = (mode: Protection['mode']): Protection | null =>
      config.turnstile ? { siteKey: config.turnstile.siteKey, linkId: row.id, mode } : null;

    if (row.type === 'direct') {
      if (!row.targetUrl) return notFound(c, domain);
      if (!row.protected) {
        track(c, row.id, 'click');
        return go(c, row.targetUrl);
      }
      // Known bots will not run the challenge: count the attempt as blocked right away.
      if (v.isBot) track(c, row.id, 'blocked');
      const p = protection('direct');
      if (!p) {
        return htmlPage(
          c,
          nonce,
          messagePage('Vérification requise', 'Ce lien est temporairement indisponible.'),
          503,
        );
      }
      return htmlPage(c, nonce, verifyPage({ meta: meta(c, row), protection: p, nonce }));
    }

    const landing = parseLanding(row.landing);
    const btnRows = db
      .select()
      .from(buttons)
      .where(and(eq(buttons.linkId, row.id), eq(buttons.visible, true)))
      .orderBy(asc(buttons.position))
      .all();
    const socialRows = db
      .select()
      .from(socials)
      .where(eq(socials.linkId, row.id))
      .orderBy(asc(socials.position))
      .all();
    const hasProtected = btnRows.some((b) => b.protected) || socialRows.some((s) => s.protected);
    if (hasProtected && v.isBot) track(c, row.id, 'blocked');

    return htmlPage(
      c,
      nonce,
      landingPage({
        meta: meta(c, row),
        landing,
        nonce,
        protection: hasProtected ? protection('landing') : null,
        buttons: btnRows.map((b) => ({
          ref: `b${b.id}`,
          href: b.protected ? null : `/_b/${b.id}`,
          label: b.label,
          thumbnail: b.thumbnail,
        })),
        socials: socialRows.map(toSocial).map((s) => ({
          ref: `s${s.id}`,
          href: s.protected ? null : `/_s/${s.id}`,
          network: s.network,
        })),
      }),
    );
  });

  return app;
}
