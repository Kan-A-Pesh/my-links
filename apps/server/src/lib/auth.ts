import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import type { AppEnv, Deps, Principal } from '../context';
import { apiKeys, sessions, users } from '../db/schema';
import { randomToken, sha256 } from './crypto';
import { httpError } from './errors';
import { requestHost } from './request';

export const SESSION_COOKIE = 'ml_session';
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

export function createSession(deps: Deps, c: Context, userId: number): void {
  const token = randomToken(32);
  const expiresAt = deps.now() + SESSION_TTL_MS;
  // Opportunistic cleanup keeps the table small without a scheduler.
  deps.db.delete(sessions).where(lt(sessions.expiresAt, deps.now())).run();
  deps.db
    .insert(sessions)
    .values({ id: sha256(token), userId, expiresAt })
    .run();
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: deps.config.production,
    sameSite: 'Lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export function destroySession(deps: Deps, c: Context): void {
  const token = getCookie(c, SESSION_COOKIE);
  if (token)
    deps.db
      .delete(sessions)
      .where(eq(sessions.id, sha256(token)))
      .run();
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

/** Cookie-authenticated writes must come from the admin origin (CSRF protection). */
export function sameOrigin(c: Context, adminHost: string): boolean {
  const origin = c.req.header('origin');
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === adminHost || host === requestHost(c);
  } catch {
    return false;
  }
}

/** Resolves the caller from a Bearer API key or the session cookie; 401 otherwise. */
export function authenticate(deps: Deps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authz = c.req.header('authorization');
    if (authz?.startsWith('Bearer ')) {
      const key = authz.slice(7).trim();
      const row = deps.db
        .select()
        .from(apiKeys)
        .where(and(eq(apiKeys.keyHash, sha256(key)), isNull(apiKeys.revokedAt)))
        .get();
      if (!row) throw httpError(401, 'Clé API invalide');
      deps.db.update(apiKeys).set({ lastUsedAt: deps.now() }).where(eq(apiKeys.id, row.id)).run();
      const principal: Principal = {
        kind: 'apikey',
        userId: null,
        role: 'admin',
        apiKeyId: row.id,
        sessionId: null,
      };
      c.set('principal', principal);
      return next();
    }

    const token = getCookie(c, SESSION_COOKIE);
    if (!token) throw httpError(401, 'Non authentifié');
    const sid = sha256(token);
    const row = deps.db
      .select({ userId: sessions.userId, role: users.role })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, deps.now())))
      .get();
    if (!row) throw httpError(401, 'Session expirée');
    if (
      c.req.method !== 'GET' &&
      c.req.method !== 'HEAD' &&
      !sameOrigin(c, deps.config.adminHost)
    ) {
      throw httpError(403, 'Origine refusée');
    }
    c.set('principal', {
      kind: 'session',
      userId: row.userId,
      role: row.role,
      apiKeyId: null,
      sessionId: sid,
    });
    return next();
  };
}

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('principal').role !== 'admin') throw httpError(403, 'Réservé aux administrateurs');
  return next();
};

/** Team and API-key management need a human admin session, never an API key. */
export const requireAdminSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const p = c.get('principal');
  if (p.kind !== 'session' || p.role !== 'admin') {
    throw httpError(403, 'Réservé aux administrateurs connectés');
  }
  return next();
};

export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('principal').kind !== 'session') throw httpError(403, 'Session utilisateur requise');
  return next();
};

/** MCP is for machine clients only: browser sessions are refused. */
export const requireApiKey: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('principal').kind !== 'apikey') throw httpError(403, 'Clé API requise');
  return next();
};
