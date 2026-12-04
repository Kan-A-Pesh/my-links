import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { events } from '../src/db/schema';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { signToken } from '../src/lib/crypto';
import { json, BOT_UA, cookieFrom, INSTAGRAM_UA, LINKS, setup, type Harness } from './helpers';

const SECRET_URL = 'https://secret.example.com/private';
const PUBLIC_URL = 'https://public.example.com/page';

async function createLink(h: Harness, cookie: string, body: Record<string, unknown>) {
  const res = await h.admin('/api/v1/links', { cookie, json: { domainId: h.domainId, ...body } });
  expect(res.status).toBe(201);
  return (await json(res)) as {
    id: number;
    buttons: { id: number; protected: boolean }[];
    socials: { id: number }[];
  };
}

function countEvents(h: Harness, linkId: number, type: 'visit' | 'click' | 'blocked') {
  return h.db
    .select()
    .from(events)
    .where(and(eq(events.linkId, linkId), eq(events.type, type)))
    .all().length;
}

async function landing(h: Harness) {
  const cookie = await h.login();
  const link = await createLink(h, cookie, {
    slug: 'me',
    type: 'landing',
    landing: { name: 'Alice <script>alert(1)</script>' },
    buttons: [
      { label: 'Privé', url: SECRET_URL, utm: { source: 'bio' } },
      { label: 'Public', url: PUBLIC_URL, protected: false },
      { label: 'Caché', url: 'https://hidden.example.com', protected: false, visible: false },
    ],
    socials: [
      { network: 'onlyfans', url: 'https://onlyfans.com/alice' },
      { network: 'instagram', url: 'https://instagram.com/alice', protected: false },
    ],
  });
  return { cookie, link };
}

describe('protected links (anti-bot)', () => {
  it('defaults new links, buttons and socials to protected', async () => {
    const h = await setup();
    const cookie = await h.login();
    const link = await createLink(h, cookie, {
      slug: 'x',
      type: 'landing',
      buttons: [{ label: 'a', url: SECRET_URL }],
      socials: [{ network: 'x', url: 'https://x.com/a' }],
    });
    expect(link.buttons[0]?.protected).toBe(true);
    const full = await json(await h.admin(`/api/v1/links/${link.id}`, { cookie }));
    expect(full.protected).toBe(true);
    expect(full.socials[0].protected).toBe(true);
  });

  it('never puts protected destinations in the landing HTML, for any client', async () => {
    const h = await setup();
    const { link } = await landing(h);
    for (const ua of [undefined, BOT_UA, INSTAGRAM_UA]) {
      const res = await h.pub('/me', { ua });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).not.toContain('secret.example.com');
      expect(body).not.toContain('onlyfans.com');
      expect(body).not.toContain('hidden.example.com');
      expect(body).toContain(`data-p="b${link.buttons[0]?.id}"`);
      expect(body).toContain(`href="/_b/${link.buttons[1]?.id}"`);
      expect(body).toContain('challenges.cloudflare.com/turnstile');
      // Escaped user content.
      expect(body).not.toContain('<script>alert(1)</script>');
      expect(body).toContain('&lt;script&gt;');
      // White label: no product name and no footer on public pages.
      expect(body).not.toMatch(/my-links|Mes liens|<footer/i);
    }
  });

  it('never exposes the configured interface name on link domains', async () => {
    const h = await setup();
    const { cookie } = await landing(h);
    const put = await h.admin('/api/v1/settings/branding', {
      cookie,
      method: 'PUT',
      json: { name: 'Zorglub Studio' },
    });
    expect(put.status).toBe(200);
    expect(await json(await h.admin('/api/v1/auth/branding'))).toEqual({ name: 'Zorglub Studio' });
    const landingPage = await h.pub('/me');
    expect(landingPage.status).toBe(200);
    const page = await landingPage.text();
    expect(page).toContain('data-p=');
    expect(page).not.toContain('Zorglub');
    const endpoint = await h.pub('/api/v1/auth/branding');
    expect(endpoint.status).not.toBe(200);
    expect(await endpoint.text()).not.toContain('Zorglub');
  });

  it('counts known bots hitting a protected page as blocked attempts', async () => {
    const h = await setup();
    const { link } = await landing(h);
    await h.pub('/me', { ua: BOT_UA });
    await h.pub('/me');
    expect(countEvents(h, link.id, 'visit')).toBe(2);
    expect(countEvents(h, link.id, 'blocked')).toBe(1);
  });

  it('refuses reveal when Turnstile fails and records a blocked attempt', async () => {
    const h = await setup();
    const { link } = await landing(h);
    h.turnstile.result = { success: false, errorCodes: ['invalid-input-response'] };
    const res = await h.pub('/_reveal', { json: { linkId: link.id, token: 'bad' } });
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('secret.example.com');
    expect(countEvents(h, link.id, 'blocked')).toBe(1);
  });

  it('refuses a Turnstile token solved on another hostname', async () => {
    const h = await setup();
    const { link } = await landing(h);
    h.turnstile.result = { success: true, hostname: 'evil.test', errorCodes: [] };
    const res = await h.pub('/_reveal', { json: { linkId: link.id, token: 'ok' } });
    expect(res.status).toBe(403);
    h.turnstile.result = { success: true, errorCodes: [] };
    const noHost = await h.pub('/_reveal', { json: { linkId: link.id, token: 'ok' } });
    expect(noHost.status).toBe(403);
  });

  it('refuses a Turnstile token solved for another link or mode on the same host', async () => {
    const h = await setup();
    const { cookie, link } = await landing(h);
    const other = await createLink(h, cookie, {
      slug: 'other',
      type: 'landing',
      buttons: [{ label: 'x', url: SECRET_URL }],
    });
    h.turnstile.result = {
      success: true,
      hostname: LINKS,
      cdata: String(other.id),
      action: 'landing',
      errorCodes: [],
    };
    expect((await h.pub('/_reveal', { json: { linkId: link.id, token: 'ok' } })).status).toBe(403);
    h.turnstile.result = {
      success: true,
      hostname: LINKS,
      cdata: String(link.id),
      action: 'direct',
      errorCodes: [],
    };
    expect((await h.pub('/_reveal', { json: { linkId: link.id, token: 'ok' } })).status).toBe(403);
    h.turnstile.result = { success: true, hostname: LINKS, errorCodes: [] };
    expect((await h.pub('/_reveal', { json: { linkId: link.id, token: 'ok' } })).status).toBe(200);
    expect(cookie).toBeTruthy();
  });

  it('reveals opaque click URLs, never the destination, after a successful check', async () => {
    const h = await setup();
    const { link } = await landing(h);
    const res = await h.pub('/_reveal', { json: { linkId: link.id, token: 'tok' } });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('secret.example.com');
    const { items } = JSON.parse(text) as { items: { ref: string; href: string }[] };
    expect(items.map((i) => i.ref).sort()).toEqual(
      [`b${link.buttons[0]?.id}`, `s${link.socials[0]?.id}`].sort(),
    );
    expect(h.turnstile.calls[0]).toEqual({ token: 'tok', ip: '203.0.113.7' });

    const btn = items.find((i) => i.ref.startsWith('b'));
    const go = await h.pub(btn?.href ?? '');
    expect(go.status).toBe(302);
    expect(go.headers.get('location')).toBe(`${SECRET_URL}?utm_source=bio`);
    expect(countEvents(h, link.id, 'click')).toBe(1);
  });

  it('rejects tampered, expired, foreign-host and wrong-purpose click tokens', async () => {
    const h = await setup();
    const { link } = await landing(h);
    const { items } = (await json(
      await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }),
    )) as {
      items: { href: string }[];
    };
    const href = items[0]?.href ?? '';
    // Tampered signature.
    expect((await h.pub(`${href.slice(0, -2)}xx`)).status).toBe(403);
    // Forged payload with another purpose' signature.
    const forged = signToken(h.config.appSecret, 'pw', {
      k: 'b',
      id: link.buttons[0]?.id,
      l: link.id,
      exp: h.clock.now + 1e6,
    });
    expect((await h.pub(`/_c/${forged}`)).status).toBe(403);
    // Another domain cannot use it.
    const other = await h.app.request(`http://other.test${href}`, {
      headers: { host: 'other.test' },
    });
    expect(other.status).not.toBe(302);
    // Expired.
    h.clock.now += 11 * 60 * 1000;
    const expired = await h.pub(href);
    expect(expired.status).toBe(403);
    expect(countEvents(h, link.id, 'blocked')).toBe(1);
  });

  it('refuses a click grant once the destination or its protection changed', async () => {
    const h = await setup();
    const { cookie, link } = await landing(h);
    const reveal = async () =>
      (await json(await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }))) as {
        items: { ref: string; href: string }[];
      };
    const ref = `b${link.buttons[0]?.id}`;
    const before = (await reveal()).items.find((i) => i.ref === ref)?.href ?? '';
    const current = await json(await h.admin(`/api/v1/links/${link.id}`, { cookie }));
    const edit = (buttons: unknown[]) =>
      h.admin(`/api/v1/links/${link.id}`, {
        cookie,
        method: 'PUT',
        json: {
          domainId: h.domainId,
          slug: 'me',
          type: 'landing',
          buttons,
          socials: current.socials,
        },
      });
    await edit(
      current.buttons.map((b: { id: number }, i: number) =>
        i === 0 ? { ...b, url: 'https://elsewhere.example.com/' } : b,
      ),
    );
    expect((await h.pub(before)).status).toBe(403);

    const fresh = (await reveal()).items.find((i) => i.ref === ref)?.href ?? '';
    expect((await h.pub(fresh)).headers.get('location')).toContain('elsewhere.example.com');
    const updated = await json(await h.admin(`/api/v1/links/${link.id}`, { cookie }));
    await edit(
      updated.buttons.map((b: { id: number }, i: number) =>
        i === 0 ? { ...b, protected: false } : b,
      ),
    );
    expect((await h.pub(fresh)).status).toBe(403);
  });

  it('keeps protected buttons unreachable through the public button route', async () => {
    const h = await setup();
    const { link } = await landing(h);
    expect((await h.pub(`/_b/${link.buttons[0]?.id}`)).status).toBe(404);
    expect((await h.pub(`/_b/${link.buttons[2]?.id}`)).status).toBe(404); // hidden
    expect((await h.pub(`/_s/${link.socials[0]?.id}`)).status).toBe(404);
    const pubBtn = await h.pub(`/_b/${link.buttons[1]?.id}`);
    expect(pubBtn.status).toBe(302);
    expect(pubBtn.headers.get('location')).toBe(PUBLIC_URL);
  });

  it('serves a verification page for a protected direct link, then redirects via a click token', async () => {
    const h = await setup();
    const cookie = await h.login();
    const link = await createLink(h, cookie, {
      slug: 'go',
      type: 'direct',
      targetUrl: SECRET_URL,
      metaTitle: 'Mon lien',
    });
    const page = await h.pub('/go', { ua: INSTAGRAM_UA });
    expect(page.status).toBe(200);
    const body = await page.text();
    expect(body).not.toContain('secret.example.com');
    expect(body).toContain('Mon lien');
    expect(page.headers.get('content-security-policy')).toContain('challenges.cloudflare.com');
    expect(countEvents(h, link.id, 'blocked')).toBe(1);

    const { href } = (await json(
      await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }),
    )) as { href: string };
    expect(href).toMatch(/^\/_c\//);
    const go = await h.pub(href);
    expect(go.status).toBe(302);
    expect(go.headers.get('location')).toBe(SECRET_URL);
  });

  it('redirects a public direct link immediately and counts the click', async () => {
    const h = await setup();
    const cookie = await h.login();
    const pub = await createLink(h, cookie, {
      slug: 'pub',
      type: 'direct',
      targetUrl: PUBLIC_URL,
      protected: false,
    });
    const res = await h.pub('/pub');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(PUBLIC_URL);
    expect(countEvents(h, pub.id, 'visit')).toBe(1);
    expect(countEvents(h, pub.id, 'click')).toBe(1);
  });

  it('fails closed when Turnstile is not configured', async () => {
    const h = await setup({ turnstile: false });
    const cookie = await h.login();
    const link = await createLink(h, cookie, { slug: 'go', type: 'direct', targetUrl: SECRET_URL });
    const page = await h.pub('/go');
    expect(page.status).toBe(503);
    expect(await page.text()).not.toContain('secret.example.com');
    expect((await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } })).status).toBe(503);
  });

  it('tells visitors protected links are unavailable when Turnstile is not configured', async () => {
    const h = await setup({ turnstile: false });
    await landing(h);
    const body = await (await h.pub('/me')).text();
    expect(body).toContain('momentanément indisponibles');
    expect(body).not.toContain('class="spin"');
    expect(body).not.toContain('secret.example.com');
  });

  it('retires buttons and socials when a landing page becomes a direct link', async () => {
    const h = await setup();
    const { cookie, link } = await landing(h);
    const { items } = (await json(
      await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }),
    )) as {
      items: { href: string }[];
    };
    const current = await json(await h.admin(`/api/v1/links/${link.id}`, { cookie }));
    const res = await h.admin(`/api/v1/links/${link.id}`, {
      cookie,
      method: 'PUT',
      json: { ...current, type: 'direct', protected: false, targetUrl: PUBLIC_URL },
    });
    expect(res.status).toBe(200);
    expect((await h.pub(`/_b/${link.buttons[1]?.id}`)).status).toBe(404);
    expect((await h.pub(`/_s/${link.socials[1]?.id}`)).status).toBe(404);
    expect((await h.pub(items[0]?.href ?? '')).status).toBe(403);
  });

  it('voids a grant when its link moves to another domain', async () => {
    const h = await setup();
    const { cookie, link } = await landing(h);
    const { items } = (await json(
      await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }),
    )) as {
      items: { href: string }[];
    };
    const href = items[0]?.href ?? '';
    const other = await json(
      await h.admin('/api/v1/domains', { cookie, json: { hostname: 'other.test' } }),
    );
    const current = await json(await h.admin(`/api/v1/links/${link.id}`, { cookie }));
    await h.admin(`/api/v1/links/${link.id}`, {
      cookie,
      method: 'PUT',
      json: { ...current, domainId: other.id },
    });
    const res = await h.app.request(`http://other.test${href}`, {
      headers: { host: 'other.test' },
    });
    expect(res.status).toBe(403);
  });

  it('stops honouring issued grants once Turnstile is switched off', async () => {
    const h = await setup();
    const { link } = await landing(h);
    const { items } = (await json(
      await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } }),
    )) as {
      items: { href: string }[];
    };
    const href = items[0]?.href ?? '';
    const locked = createApp({
      db: h.db,
      config: { ...h.config, turnstile: null },
      turnstile: null,
      geo: () => 'FR',
      geoLoaded: true,
      now: () => h.clock.now,
    });
    const res = await locked.request(`http://${LINKS}${href}`, { headers: { host: LINKS } });
    expect(res.status).toBe(403);
    expect(res.headers.get('location')).toBeNull();
  });

  it('loads the challenge script with a failure handler', async () => {
    const h = await setup();
    await landing(h);
    const body = await (await h.pub('/me')).text();
    expect(body).toContain('ts.onerror=fail');
    expect(body).toContain('setTimeout(fail,20000)');
  });

  it('rejects oversized reveal and password bodies', async () => {
    const h = await setup();
    const { link } = await landing(h);
    const big = await h.pub('/_reveal', { json: { linkId: link.id, token: 'x'.repeat(20_000) } });
    expect(big.status).toBe(413);
    const form = await h.pub('/me', {
      method: 'POST',
      body: new URLSearchParams({ password: 'x'.repeat(10_000) }),
    });
    expect(form.status).toBe(413);
  });

  it('does not reveal a link from another domain', async () => {
    const h = await setup();
    const { link } = await landing(h);
    const res = await h.app.request('http://other.test/_reveal', {
      method: 'POST',
      headers: { host: 'other.test', 'content-type': 'application/json' },
      body: JSON.stringify({ linkId: link.id, token: 't' }),
    });
    expect(res.status).toBe(404);
  });
});

describe('public routing', () => {
  it('handles disabled, unknown and root paths with domain redirects', async () => {
    const h = await setup();
    const cookie = await h.login();
    await h.admin(`/api/v1/domains/${h.domainId}`, {
      cookie,
      method: 'PATCH',
      json: {
        rootRedirect: 'https://home.example.com/',
        notFoundRedirect: 'https://home.example.com/404',
      },
    });
    const link = await createLink(h, cookie, {
      slug: 'off',
      type: 'direct',
      targetUrl: PUBLIC_URL,
      enabled: false,
    });
    expect((await h.pub('/')).headers.get('location')).toBe('https://home.example.com/');
    expect((await h.pub('/nope')).headers.get('location')).toBe('https://home.example.com/404');
    expect((await h.pub('/off')).headers.get('location')).toBe('https://home.example.com/404');
    expect(countEvents(h, link.id, 'visit')).toBe(0);
    const unknownHost = await h.app.request('http://nobody.test/x', {
      headers: { host: 'nobody.test' },
    });
    expect(unknownHost.status).toBe(404);
  });

  it('applies the geo filter with its fallback URL', async () => {
    const h = await setup();
    const cookie = await h.login();
    await createLink(h, cookie, {
      slug: 'geo',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
      geoMode: 'block',
      geoCountries: ['FR'],
      geoFallbackUrl: 'https://fallback.example.com/',
    });
    h.geo.country = 'FR';
    expect((await h.pub('/geo')).headers.get('location')).toBe('https://fallback.example.com/');
    h.geo.country = 'BE';
    expect((await h.pub('/geo')).headers.get('location')).toBe(PUBLIC_URL);
  });

  it('never lets caches store gated redirects', async () => {
    const h = await setup();
    const cookie = await h.login();
    await createLink(h, cookie, {
      slug: 'g',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
      geoMode: 'block',
      geoCountries: ['FR'],
      geoFallbackUrl: 'https://fallback.example.com/',
    });
    h.geo.country = 'FR';
    expect((await h.pub('/g')).headers.get('cache-control')).toBe('no-store');
    h.geo.country = 'BE';
    const ok = await h.pub('/g');
    expect(ok.headers.get('location')).toBe(PUBLIC_URL);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    await createLink(h, cookie, {
      slug: 'pw',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
      password: 'open-sesame',
    });
    const form = await h.pub('/pw', {
      method: 'POST',
      body: new URLSearchParams({ password: 'open-sesame' }),
    });
    expect(form.status).toBe(303);
    expect(form.headers.get('cache-control')).toBe('no-store');
  });

  it('treats an unknown country as not listed in allow mode', async () => {
    const h = await setup();
    const cookie = await h.login();
    await createLink(h, cookie, {
      slug: 'geo',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
      geoMode: 'allow',
      geoCountries: ['FR'],
    });
    h.geo.country = null;
    expect((await h.pub('/geo')).status).toBe(403);
  });

  it('protects a link with a password, with rate limiting', async () => {
    const h = await setup();
    const cookie = await h.login();
    const link = await createLink(h, cookie, {
      slug: 'pw',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
      password: 'open-sesame',
    });
    const form = await h.pub('/pw');
    expect(await form.text()).toContain('type="password"');
    expect(countEvents(h, link.id, 'visit')).toBe(0);

    const bad = await h.pub('/pw', {
      method: 'POST',
      body: new URLSearchParams({ password: 'nope' }),
    });
    expect(bad.status).toBe(403);

    const ok = await h.pub('/pw', {
      method: 'POST',
      body: new URLSearchParams({ password: 'open-sesame' }),
    });
    expect(ok.status).toBe(303);
    const pw = cookieFrom(ok);
    const go = await h.pub('/pw', { cookie: pw });
    expect(go.headers.get('location')).toBe(PUBLIC_URL);
    // Reveal also requires the password cookie.
    expect((await h.pub('/_reveal', { json: { linkId: link.id, token: 't' } })).status).toBe(403);

    for (let i = 0; i < 10; i++)
      await h.pub('/pw', { method: 'POST', body: new URLSearchParams({ password: 'x' }) });
    const limited = await h.pub('/pw', {
      method: 'POST',
      body: new URLSearchParams({ password: 'open-sesame' }),
    });
    expect(await limited.text()).toContain('Trop de tentatives');
  });

  it('lets links use slugs that look like technical routes', async () => {
    const h = await setup();
    const cookie = await h.login();
    await createLink(h, cookie, {
      slug: 'healthz',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
    });
    await createLink(h, cookie, {
      slug: 'internal',
      type: 'direct',
      protected: false,
      targetUrl: PUBLIC_URL,
    });
    expect((await h.pub('/healthz')).headers.get('location')).toBe(PUBLIC_URL);
    expect((await h.pub('/internal')).headers.get('location')).toBe(PUBLIC_URL);
    expect((await h.pub('/_healthz')).status).toBe(200);
  });

  it('serves the admin page /api, keeping JSON 404s for the REST namespace', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'ml-dist-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>admin</title>');
    const h = await setup();
    const app = createApp({
      db: h.db,
      config: { ...h.config, adminDist: dist },
      turnstile: null,
      geo: () => null,
      geoLoaded: true,
      now: () => h.clock.now,
    });
    const page = await app.request('http://admin.test/api', { headers: { host: 'admin.test' } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<title>admin</title>');
    const rest = await app.request('http://admin.test/api/v1/nope', {
      headers: { host: 'admin.test' },
    });
    expect(rest.status).toBe(401);
  });

  it('answers the Caddy on-demand TLS check for declared domains only', async () => {
    const h = await setup();
    expect((await h.pub('/_internal/tls-check?domain=links.test')).status).toBe(200);
    expect((await h.pub('/_internal/tls-check?domain=admin.test')).status).toBe(200);
    expect((await h.pub('/_internal/tls-check?domain=evil.test')).status).toBe(404);
  });
});
