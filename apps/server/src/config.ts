import { userInputSchema } from '@my-links/shared';
import { randomBytes } from 'node:crypto';

export interface Config {
  production: boolean;
  port: number;
  dataDir: string;
  databaseFile: string;
  uploadsDir: string;
  adminDist: string | null;
  /** Hostname (without port) serving the admin UI, the API and MCP. */
  adminHost: string;
  /** Exact origins (scheme://host[:port]) allowed to send cookie-authenticated writes. */
  adminOrigins: string[];
  /** Secret used to sign sessions tickets, click tokens and password cookies. */
  appSecret: string;
  /** Trust the right-most X-Forwarded-For entry (set behind Caddy). */
  trustProxy: boolean;
  turnstile: { siteKey: string; secretKey: string; testMode: boolean } | null;
  geoDatabase: string | null;
  bootstrapAdmin: { email: string; password: string; name: string } | null;
  version: string;
}

/** Cloudflare's documented test keys: the widget always passes. Dev only. */
export const TURNSTILE_TEST_KEYS = {
  siteKey: '1x00000000000000000000AA',
  secretKey: '1x0000000000000000000000000000000AA',
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const dataDir = env.DATA_DIR ?? './data';
  const appSecret = env.APP_SECRET ?? '';
  if (production && appSecret.length < 32) {
    throw new Error('APP_SECRET doit faire au moins 32 caractères en production');
  }
  const adminHost = (env.ADMIN_HOST ?? 'localhost').toLowerCase();
  const adminOrigins = env.ADMIN_ORIGIN
    ? env.ADMIN_ORIGIN.split(',').map((o) => new URL(o.trim()).origin)
    : production
      ? [`https://${adminHost}`]
      : // Local development: API on :3000, admin through the Vite dev server on :5173.
        [`https://${adminHost}`, `http://${adminHost}:3000`, 'http://localhost:5173'];

  let turnstile: Config['turnstile'] = null;
  if (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY) {
    const testKeys =
      env.TURNSTILE_SITE_KEY === TURNSTILE_TEST_KEYS.siteKey ||
      env.TURNSTILE_SECRET_KEY === TURNSTILE_TEST_KEYS.secretKey;
    if (production && testKeys) {
      throw new Error(
        'Les clés de test Turnstile laissent passer tous les robots : utilisez vos vraies clés en production',
      );
    }
    turnstile = {
      siteKey: env.TURNSTILE_SITE_KEY,
      secretKey: env.TURNSTILE_SECRET_KEY,
      testMode: testKeys,
    };
  } else if (!production) {
    turnstile = { ...TURNSTILE_TEST_KEYS, testMode: true };
  }

  let bootstrapAdmin: Config['bootstrapAdmin'] = null;
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    // Same rules as a team member created from the admin: the first account is created once,
    // so an unusable e-mail or password must stop the start-up instead of locking you out.
    const parsed = userInputSchema.safeParse({
      email: env.ADMIN_EMAIL,
      name: env.ADMIN_NAME ?? 'Admin',
      role: 'admin',
      password: env.ADMIN_PASSWORD,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `Administrateur initial invalide (${issue?.path.join('.') ?? 'ADMIN_*'} : ${issue?.message ?? 'valeur refusée'})`,
      );
    }
    bootstrapAdmin = {
      email: parsed.data.email,
      password: parsed.data.password,
      name: parsed.data.name,
    };
  }

  return {
    production,
    port: Number(env.PORT ?? 3000),
    dataDir,
    databaseFile: env.DATABASE_FILE ?? `${dataDir}/my-links.db`,
    uploadsDir: env.UPLOADS_DIR ?? `${dataDir}/uploads`,
    adminDist: env.ADMIN_DIST ?? null,
    adminHost,
    adminOrigins,
    appSecret: appSecret || randomBytes(32).toString('hex'),
    trustProxy: env.TRUST_PROXY === 'true' || env.TRUST_PROXY === '1',
    turnstile,
    geoDatabase: env.GEOIP_DB ?? null,
    bootstrapAdmin,
    version: env.APP_VERSION ?? 'dev',
  };
}
