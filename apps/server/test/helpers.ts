import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { loadConfig, type Config } from '../src/config';
import { openDatabase } from '../src/db/client';
import { eq } from 'drizzle-orm';
import { domains, links, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/password';
import type { TurnstileResult } from '../src/lib/turnstile';

export const ADMIN = 'admin.test';
export const LINKS = 'links.test';
export const PASSWORD = 'correct-horse-battery';

export interface Harness {
  app: ReturnType<typeof createApp>;
  db: ReturnType<typeof openDatabase>['db'];
  config: Config;
  clock: { now: number };
  turnstile: {
    result: TurnstileResult;
    calls: { token: string; ip: string | null }[];
    solvedFor: { cdata?: string; action?: string };
  };
  geo: { country: string | null };
  /** Request on the admin host with an optional session cookie. */
  admin: (
    path: string,
    init?: RequestInit & { cookie?: string; json?: unknown },
  ) => Promise<Response>;
  /** Request on the public link domain. */
  pub: (
    path: string,
    init?: RequestInit & { cookie?: string; json?: unknown; ua?: string },
  ) => Promise<Response>;
  login: (email?: string, password?: string) => Promise<string>;
  createUser: (email: string, role: 'admin' | 'editor') => Promise<number>;
  domainId: number;
}

const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

export async function setup(opts: { turnstile?: boolean } = {}): Promise<Harness> {
  const dataDir = mkdtempSync(join(tmpdir(), 'ml-test-'));
  mkdirSync(join(dataDir, 'uploads'));
  const config: Config = {
    ...loadConfig({
      NODE_ENV: 'test',
      ADMIN_HOST: ADMIN,
      APP_SECRET: 'x'.repeat(40),
      DATA_DIR: dataDir,
    }),
    turnstile:
      opts.turnstile === false
        ? null
        : { siteKey: 'site-key', secretKey: 'secret', testMode: false },
    trustProxy: true,
  };
  const { db } = openDatabase(':memory:');
  const clock = { now: Date.parse('2026-06-15T12:00:00Z') };
  const turnstile: Harness['turnstile'] = {
    solvedFor: {},
    result: { success: true, hostname: LINKS, errorCodes: [] },
    calls: [],
  };
  const geo = { country: 'FR' as string | null };
  const app = createApp({
    db,
    config,
    turnstile:
      opts.turnstile === false
        ? null
        : async (token, ip) => {
            turnstile.calls.push({ token, ip });
            // Like Cloudflare, echo the widget context of the page being unlocked unless a
            // test overrides it.
            return { ...turnstile.solvedFor, ...turnstile.result };
          },
    geo: () => geo.country,
    geoLoaded: true,
    now: () => clock.now,
  });

  const request =
    (host: string) =>
    (path: string, init: RequestInit & { cookie?: string; json?: unknown; ua?: string } = {}) => {
      const headers = new Headers(init.headers);
      headers.set('host', host);
      headers.set('x-forwarded-for', headers.get('x-forwarded-for') ?? '203.0.113.7');
      headers.set('user-agent', init.ua ?? BROWSER_UA);
      if (init.cookie) headers.set('cookie', init.cookie);
      let body = init.body;
      if (init.json !== undefined) {
        headers.set('content-type', 'application/json');
        body = JSON.stringify(init.json);
      }
      if (
        path === '/_reveal' &&
        init.json &&
        typeof init.json === 'object' &&
        'linkId' in init.json
      ) {
        const linkId = Number(init.json.linkId);
        const row = db.select({ type: links.type }).from(links).where(eq(links.id, linkId)).get();
        turnstile.solvedFor = {
          cdata: String(linkId),
          action: row?.type === 'direct' ? 'direct' : 'landing',
        };
      }
      const method = init.method ?? (init.json !== undefined ? 'POST' : 'GET');
      if (method !== 'GET' && !headers.has('origin')) headers.set('origin', `https://${host}`);
      return Promise.resolve(
        app.request(`http://${host}${path}`, { ...init, method, headers, body }),
      );
    };

  await (async () => {
    db.insert(users)
      .values({
        email: 'owner@test.dev',
        name: 'Owner',
        role: 'admin',
        passwordHash: await hashPassword(PASSWORD),
      })
      .run();
  })();
  const domainId = db.insert(domains).values({ hostname: LINKS }).returning().get().id;

  const admin = request(ADMIN);
  const h: Harness = {
    app,
    db,
    config,
    clock,
    turnstile,
    geo,
    admin,
    pub: request(LINKS),
    domainId,
    async login(email = 'owner@test.dev', password = PASSWORD) {
      const res = await admin('/api/v1/auth/login', { json: { email, password } });
      if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
      const cookie = res.headers.get('set-cookie')?.split(';')[0];
      if (!cookie) throw new Error('no cookie');
      return cookie;
    },
    async createUser(email, role) {
      return db
        .insert(users)
        .values({ email, name: email, role, passwordHash: await hashPassword(PASSWORD) })
        .returning()
        .get().id;
    },
  };
  return h;
}

export function cookieFrom(res: Response): string {
  const c = res.headers.get('set-cookie')?.split(';')[0];
  if (!c) throw new Error('no set-cookie');
  return c;
}

export const BOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
export const INSTAGRAM_UA =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

/** Loose JSON access for assertions (tests only). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;
export const json = (res: Response): Promise<J> => res.json();
