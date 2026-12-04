import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { and, eq, isNull, lt, ne, or } from 'drizzle-orm';
import QRCode from 'qrcode';
import {
  changePasswordSchema,
  loginSchema,
  profileSchema,
  totpConfirmSchema,
  totpDisableSchema,
  totpLoginSchema,
  type Branding,
  type Me,
} from '@my-links/shared';
import type { AppEnv, Deps } from '../context';
import { backupCodes, sessions, users } from '../db/schema';
import { getCookie } from 'hono/cookie';
import {
  SESSION_COOKIE,
  authenticate,
  createSession,
  destroySession,
  requireSession,
  sameOrigin,
} from '../lib/auth';
import { randomToken, sha256, signToken, verifyToken } from '../lib/crypto';
import { httpError, parseJson } from '../lib/errors';
import { hashPassword, verifyPassword } from '../lib/password';
import { RateLimiter } from '../lib/rate-limit';
import { clientIp } from '../lib/request';
import { getBrandName } from '../services/settings';
import {
  generateBackupCodes,
  newTotpSecret,
  normalizeBackupCode,
  totpUri,
  matchTotp,
} from '../lib/totp';

const TICKET_TTL_MS = 5 * 60 * 1000;

const ticketSchema = z.object({
  uid: z.number().int().positive(),
  pv: z.string(),
  exp: z.number(),
});

/** Short fingerprint of the password hash: changes whenever the password does. */
function credentialVersion(passwordHash: string): string {
  return sha256(passwordHash).slice(0, 16);
}
// Real hash compared against when the e-mail is unknown, so timing does not reveal accounts.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= hashPassword(randomToken(16)));

function toMe(u: typeof users.$inferSelect): Me {
  return { id: u.id, email: u.email, name: u.name, role: u.role, totpEnabled: u.totpEnabled };
}

type Tx = Parameters<Parameters<Deps['db']['transaction']>[0]>[0];

/** Replaces the user's recovery codes; call inside the transaction that justifies it. */
function replaceBackupCodes(tx: Tx, userId: number): string[] {
  const codes = generateBackupCodes();
  tx.delete(backupCodes).where(eq(backupCodes.userId, userId)).run();
  for (const code of codes) {
    tx.insert(backupCodes)
      .values({ userId, codeHash: sha256(normalizeBackupCode(code)) })
      .run();
  }
  return codes;
}

export function authRoutes(deps: Deps) {
  // 5 failed attempts per account and 20 per IP within 15 minutes.
  const accountLimiter = new RateLimiter(5, 15 * 60_000, deps.now);
  const ipLimiter = new RateLimiter(20, 15 * 60_000, deps.now);
  const totpLimiter = new RateLimiter(5, 15 * 60_000, deps.now);

  const app = new Hono<AppEnv>();
  const originGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
    if (!sameOrigin(c, deps.config.adminOrigins)) throw httpError(403, 'Origine refusée');
    return next();
  };

  // Login stages set the session cookie: only the admin itself may call them, so another
  // site cannot sign a visitor into an account of its choosing.
  app.use('/login/*', originGuard);
  app.use('/login', originGuard);

  app.post('/login', async (c) => {
    const ip = clientIp(c, deps.config.trustProxy) ?? 'unknown';
    const { email, password } = await parseJson(c, loginSchema);
    // Each attempt is counted before the (slow) hash check, so parallel requests cannot
    // all slip under the limit; a success refunds the account counter.
    // Each attempt is counted before the (slow) hash check, so parallel requests cannot all
    // slip under the limit. An IP that is already throttled does not spend the account quota.
    if (!ipLimiter.hit(ip) || !accountLimiter.hit(email)) {
      throw httpError(429, 'Trop de tentatives, réessayez dans 15 minutes');
    }
    const user = deps.db.select().from(users).where(eq(users.email, email)).get();
    const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
    if (!user || !ok) {
      throw httpError(401, 'E-mail ou mot de passe incorrect');
    }
    // The hash check yields to other requests: if the password or 2FA changed meanwhile,
    // the verified credentials are stale and must not open a session.
    const current = deps.db.select().from(users).where(eq(users.id, user.id)).get();
    if (
      !current ||
      current.passwordHash !== user.passwordHash ||
      current.totpEnabled !== user.totpEnabled
    ) {
      throw httpError(401, 'E-mail ou mot de passe incorrect');
    }
    accountLimiter.reset(email);
    if (current.totpEnabled) {
      const ticket = signToken(deps.config.appSecret, 'totp-ticket', {
        uid: current.id,
        pv: credentialVersion(current.passwordHash),
        exp: deps.now() + TICKET_TTL_MS,
      });
      return c.json({ totpRequired: true, ticket });
    }
    createSession(deps, c, current.id);
    return c.json({ totpRequired: false, user: toMe(current) });
  });

  app.post('/login/totp', async (c) => {
    const { ticket, code } = await parseJson(c, totpLoginSchema);
    const payload = ticketSchema.safeParse(
      verifyToken(deps.config.appSecret, 'totp-ticket', ticket),
    );
    if (!payload.success || payload.data.exp < deps.now()) {
      throw httpError(401, 'Session de connexion expirée, recommencez');
    }
    const key = `uid:${payload.data.uid}`;
    if (!totpLimiter.hit(key))
      throw httpError(429, 'Trop de tentatives, réessayez dans 15 minutes');
    const user = deps.db.select().from(users).where(eq(users.id, payload.data.uid)).get();
    // A password change after the first step invalidates the pending login.
    if (
      !user ||
      !user.totpEnabled ||
      !user.totpSecret ||
      credentialVersion(user.passwordHash) !== payload.data.pv
    ) {
      throw httpError(401, 'Session de connexion expirée, recommencez');
    }

    // A TOTP code is single-use: the step is consumed with a conditional update, so neither
    // a replay nor a concurrent request can reuse it (RFC 6238 §5.2).
    const step = matchTotp(user.totpSecret, code, deps.now());
    let valid =
      step !== null &&
      deps.db
        .update(users)
        .set({ totpLastStep: step })
        .where(
          and(
            eq(users.id, user.id),
            eq(users.totpSecret, user.totpSecret),
            or(isNull(users.totpLastStep), lt(users.totpLastStep, step)),
          ),
        )
        .run().changes === 1;
    if (!valid && step === null) {
      const normalized = normalizeBackupCode(code);
      if (normalized.length === 10) {
        const row = deps.db
          .select()
          .from(backupCodes)
          .where(
            and(
              eq(backupCodes.userId, user.id),
              eq(backupCodes.codeHash, sha256(normalized)),
              isNull(backupCodes.usedAt),
            ),
          )
          .get();
        if (row) {
          // Conditional update: a concurrent request cannot consume the same code twice.
          const res = deps.db
            .update(backupCodes)
            .set({ usedAt: deps.now() })
            .where(and(eq(backupCodes.id, row.id), isNull(backupCodes.usedAt)))
            .run();
          valid = res.changes === 1;
        }
      }
    }
    if (!valid) throw httpError(401, 'Code invalide');
    totpLimiter.reset(key);
    createSession(deps, c, user.id);
    return c.json({ user: toMe(user) });
  });

  app.post('/logout', (c) => {
    // Same CSRF rule as other cookie writes; logging out without a cookie stays idempotent.
    if (getCookie(c, SESSION_COOKIE) && !sameOrigin(c, deps.config.adminOrigins)) {
      throw httpError(403, 'Origine refusée');
    }
    destroySession(deps, c);
    return c.json({ ok: true });
  });

  // Read by the login page, before any session exists. Served on the admin host only.
  app.get('/branding', (c) => c.json({ name: getBrandName(deps.db) } satisfies Branding));

  /* ---------------- authenticated ---------------- */
  const authed = new Hono<AppEnv>();
  authed.use('*', authenticate(deps), requireSession);

  const currentUser = (uid: number | null) => {
    const user = uid ? deps.db.select().from(users).where(eq(users.id, uid)).get() : undefined;
    if (!user) throw httpError(401, 'Non authentifié');
    return user;
  };

  authed.get('/me', (c) => c.json(toMe(currentUser(c.get('principal').userId))));

  authed.patch('/profile', async (c) => {
    const user = currentUser(c.get('principal').userId);
    const { name } = await parseJson(c, profileSchema);
    deps.db.update(users).set({ name }).where(eq(users.id, user.id)).run();
    return c.json(toMe({ ...user, name }));
  });

  authed.post('/password', async (c) => {
    const p = c.get('principal');
    const user = currentUser(p.userId);
    const { currentPassword, newPassword } = await parseJson(c, changePasswordSchema);
    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw httpError(400, 'Mot de passe actuel incorrect');
    }
    const passwordHash = await hashPassword(newPassword);
    deps.db.transaction((tx) => {
      // The checks above awaited: refuse the write if the password was changed or this
      // session revoked in the meantime, instead of overwriting the newer credentials.
      const current = tx.select().from(users).where(eq(users.id, user.id)).get();
      const session = tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, p.sessionId ?? ''))
        .get();
      if (!current || !session || current.passwordHash !== user.passwordHash) {
        throw httpError(409, 'Le mot de passe a changé entre-temps, reconnectez-vous');
      }
      tx.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run();
      // Sign out every other device.
      tx.delete(sessions)
        .where(and(eq(sessions.userId, user.id), ne(sessions.id, p.sessionId ?? '')))
        .run();
    });
    return c.json({ ok: true });
  });

  authed.post('/totp/setup', async (c) => {
    const user = currentUser(c.get('principal').userId);
    if (user.totpEnabled) throw httpError(409, 'La double authentification est déjà active');
    const secret = newTotpSecret();
    deps.db
      .update(users)
      .set({ totpSecret: secret, totpLastStep: null })
      .where(eq(users.id, user.id))
      .run();
    const uri = totpUri(secret, user.email, getBrandName(deps.db));
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
    return c.json({ secret, uri, qr });
  });

  authed.post('/totp/confirm', async (c) => {
    const { code } = await parseJson(c, totpConfirmSchema);
    const userId = currentUser(c.get('principal').userId).id;
    // Read, verify and enable in one synchronous transaction: a concurrent /totp/setup
    // cannot swap the secret between the check and the activation.
    const codes = deps.db.transaction((tx) => {
      const user = tx.select().from(users).where(eq(users.id, userId)).get();
      if (!user) throw httpError(401, 'Non authentifié');
      if (user.totpEnabled) throw httpError(409, 'La double authentification est déjà active');
      const step = user.totpSecret ? matchTotp(user.totpSecret, code, deps.now()) : null;
      if (step === null) throw httpError(400, 'Code invalide');
      tx.update(users)
        .set({ totpEnabled: true, totpLastStep: step })
        .where(eq(users.id, userId))
        .run();
      return replaceBackupCodes(tx, userId);
    });
    return c.json({ backupCodes: codes });
  });

  authed.post('/totp/backup-codes', async (c) => {
    const user = currentUser(c.get('principal').userId);
    // Recovery codes are a second factor: a session alone is not enough to mint new ones.
    const { password } = await parseJson(c, totpDisableSchema);
    if (!user.totpEnabled) throw httpError(409, 'Activez d’abord la double authentification');
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw httpError(400, 'Mot de passe incorrect');
    }
    const sessionId = c.get('principal').sessionId ?? '';
    const codes = deps.db.transaction((tx) => {
      const current = tx.select().from(users).where(eq(users.id, user.id)).get();
      const session = tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .get();
      if (
        !session ||
        !current?.totpEnabled ||
        current.passwordHash !== user.passwordHash ||
        current.totpSecret !== user.totpSecret
      ) {
        throw httpError(409, 'Votre compte a changé entre-temps, reconnectez-vous');
      }
      return replaceBackupCodes(tx, user.id);
    });
    return c.json({ backupCodes: codes });
  });

  authed.post('/totp/disable', async (c) => {
    const p = c.get('principal');
    const user = currentUser(p.userId);
    const { password } = await parseJson(c, totpDisableSchema);
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw httpError(400, 'Mot de passe incorrect');
    }
    deps.db.transaction((tx) => {
      // Same revalidation as the password route: the hash check awaited, so the session may
      // have been revoked or the account changed in the meantime.
      const current = tx.select().from(users).where(eq(users.id, user.id)).get();
      const session = tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, p.sessionId ?? ''))
        .get();
      if (
        !current ||
        !session ||
        current.passwordHash !== user.passwordHash ||
        current.totpSecret !== user.totpSecret
      ) {
        throw httpError(409, 'Votre compte a changé entre-temps, reconnectez-vous');
      }
      tx.update(users)
        .set({ totpEnabled: false, totpSecret: null, totpLastStep: null })
        .where(eq(users.id, user.id))
        .run();
      tx.delete(backupCodes).where(eq(backupCodes.userId, user.id)).run();
    });
    return c.json({ ok: true });
  });

  app.route('/', authed);
  return app;
}
