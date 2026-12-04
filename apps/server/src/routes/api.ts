import { Hono } from 'hono';
import { and, asc, count, eq, gt, isNull, ne } from 'drizzle-orm';
import {
  apiKeyInputSchema,
  brandingSchema,
  domainInputSchema,
  domainUpdateSchema,
  groupInputSchema,
  groupReorderSchema,
  linkInputSchema,
  reorderSchema,
  statsQuerySchema,
  userInputSchema,
  userUpdateSchema,
  type ApiKey,
  type Branding,
  type Domain,
  type SystemStatus,
  type User,
} from '@my-links/shared';
import type { AppEnv, Deps, Principal } from '../context';
import { apiKeys, domains, groups, links, sessions, users } from '../db/schema';
import { authenticate, requireAdmin, requireAdminSession } from '../lib/auth';
import { randomToken, sha256 } from '../lib/crypto';
import { httpError, parseId, parseJson } from '../lib/errors';
import { hashPassword } from '../lib/password';
import { createGroup } from '../services/groups';
import { getLink, listLinks, saveLink } from '../services/links';
import { setBrandName } from '../services/settings';
import { report, summary } from '../services/stats';
import { uploadRoutes } from './uploads';

function domainsWithCounts(deps: Deps): Domain[] {
  const counts = new Map(
    deps.db
      .select({ domainId: links.domainId, n: count() })
      .from(links)
      .groupBy(links.domainId)
      .all()
      .map((r) => [r.domainId, r.n]),
  );
  return deps.db
    .select()
    .from(domains)
    .orderBy(asc(domains.hostname))
    .all()
    .map((d) => ({ ...d, linkCount: counts.get(d.id) ?? 0 }));
}

function toUser(u: typeof users.$inferSelect): User {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    totpEnabled: u.totpEnabled,
    createdAt: u.createdAt,
  };
}

function toApiKey(k: typeof apiKeys.$inferSelect): ApiKey {
  return {
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    createdAt: k.createdAt,
    lastUsedAt: k.lastUsedAt,
    revokedAt: k.revokedAt,
  };
}

export function apiRoutes(deps: Deps) {
  const { db } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', authenticate(deps));

  /**
   * Admin-session guards run before the handler awaits (body parsing, hashing): inside the
   * write transaction, confirm the acting session still exists and still belongs to an admin.
   */
  const assertActorAdmin = (tx: Pick<typeof db, 'select'>, principal: Principal) => {
    const actor = tx
      .select({ role: users.role })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, principal.sessionId ?? ''), gt(sessions.expiresAt, deps.now())))
      .get();
    if (!actor) throw httpError(401, 'Session expirée');
    if (actor.role !== 'admin') throw httpError(403, 'Réservé aux administrateurs connectés');
  };
  /** Write-time check for admin writes open to API keys: the key must still be active. */
  const assertWriterAdmin = (tx: Pick<typeof db, 'select'>, principal: Principal) => {
    if (principal.kind === 'session') return assertActorAdmin(tx, principal);
    const key = tx
      .select({ id: apiKeys.id })
      .from(apiKeys)
      .where(and(eq(apiKeys.id, principal.apiKeyId ?? 0), isNull(apiKeys.revokedAt)))
      .get();
    if (!key) throw httpError(401, 'Clé API révoquée');
  };

  /* ---------------- system ---------------- */
  app.get('/system', (c) => {
    const status: SystemStatus = {
      turnstileConfigured: deps.turnstile !== null,
      turnstileTestMode: deps.config.turnstile?.testMode ?? false,
      geoDatabase: deps.geoLoaded,
      adminHost: deps.config.adminHost,
      version: deps.config.version,
    };
    return c.json(status);
  });

  /* ---------------- settings ---------------- */
  // Interface settings belong to signed-in admins, not to API keys (whose documented
  // scope is links, groups, domains, uploads and statistics).
  app.put('/settings/branding', requireAdminSession, async (c) => {
    const { name } = await parseJson(c, brandingSchema);
    db.transaction((tx) => {
      assertActorAdmin(tx, c.get('principal'));
      setBrandName(tx, name);
    });
    return c.json({ name } satisfies Branding);
  });

  /* ---------------- links ---------------- */
  app.get('/links', (c) => c.json(listLinks(db)));

  app.get('/links/:id', (c) => {
    const link = getLink(db, parseId(c.req.param('id')));
    if (!link) throw httpError(404, 'Lien introuvable');
    return c.json(link);
  });

  app.post('/links', async (c) => {
    const input = await parseJson(c, linkInputSchema);
    return c.json(await saveLink(deps, input, null), 201);
  });

  app.put('/links/:id', async (c) => {
    const id = parseId(c.req.param('id'));
    const input = await parseJson(c, linkInputSchema);
    return c.json(await saveLink(deps, input, id));
  });

  app.patch('/links/:id/enabled', async (c) => {
    const id = parseId(c.req.param('id'));
    const body = (await c.req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (typeof body?.enabled !== 'boolean') throw httpError(400, 'enabled (booléen) requis');
    const res = db
      .update(links)
      .set({ enabled: body.enabled, updatedAt: deps.now() })
      .where(eq(links.id, id))
      .run();
    if (res.changes === 0) throw httpError(404, 'Lien introuvable');
    return c.json(getLink(db, id));
  });

  app.delete('/links/:id', (c) => {
    const res = db
      .delete(links)
      .where(eq(links.id, parseId(c.req.param('id'))))
      .run();
    if (res.changes === 0) throw httpError(404, 'Lien introuvable');
    return c.json({ ok: true });
  });

  app.post('/links/reorder', async (c) => {
    const { items } = await parseJson(c, reorderSchema);
    const groupIds = new Set(
      db
        .select({ id: groups.id })
        .from(groups)
        .all()
        .map((g) => g.id),
    );
    for (const it of items) {
      if (it.groupId !== null && !groupIds.has(it.groupId)) throw httpError(400, 'Groupe inconnu');
    }
    db.transaction((tx) => {
      for (const it of items) {
        tx.update(links)
          .set({ groupId: it.groupId, position: it.position })
          .where(eq(links.id, it.id))
          .run();
      }
    });
    return c.json({ ok: true });
  });

  /* ---------------- groups ---------------- */
  app.get('/groups', (c) =>
    c.json(db.select().from(groups).orderBy(asc(groups.position), asc(groups.id)).all()),
  );

  app.post('/groups', async (c) => {
    const { name } = await parseJson(c, groupInputSchema);
    return c.json(createGroup(db, name), 201);
  });

  app.patch('/groups/:id', async (c) => {
    const { name } = await parseJson(c, groupInputSchema);
    const row = db
      .update(groups)
      .set({ name })
      .where(eq(groups.id, parseId(c.req.param('id'))))
      .returning()
      .get();
    if (!row) throw httpError(404, 'Groupe introuvable');
    return c.json(row);
  });

  app.delete('/groups/:id', (c) => {
    // Links of the group fall back to "no group" (ON DELETE SET NULL).
    const res = db
      .delete(groups)
      .where(eq(groups.id, parseId(c.req.param('id'))))
      .run();
    if (res.changes === 0) throw httpError(404, 'Groupe introuvable');
    return c.json({ ok: true });
  });

  app.post('/groups/reorder', async (c) => {
    const { ids } = await parseJson(c, groupReorderSchema);
    db.transaction((tx) => {
      ids.forEach((id, position) =>
        tx.update(groups).set({ position }).where(eq(groups.id, id)).run(),
      );
    });
    return c.json({ ok: true });
  });

  /* ---------------- domains ---------------- */
  // Editors need the list to create links; changes are admin-only.
  app.get('/domains', (c) => c.json(domainsWithCounts(deps)));

  app.post('/domains', requireAdmin, async (c) => {
    const input = await parseJson(c, domainInputSchema);
    if (input.hostname === deps.config.adminHost)
      throw httpError(400, 'Ce domaine est réservé à l’admin');
    const row = db.transaction((tx) => {
      assertWriterAdmin(tx, c.get('principal'));
      if (
        tx
          .select({ id: domains.id })
          .from(domains)
          .where(eq(domains.hostname, input.hostname))
          .get()
      ) {
        throw httpError(409, 'Domaine déjà déclaré');
      }
      return tx.insert(domains).values(input).returning().get();
    });
    return c.json({ ...row, linkCount: 0 }, 201);
  });

  app.patch('/domains/:id', requireAdmin, async (c) => {
    const input = await parseJson(c, domainUpdateSchema);
    const row = db.transaction((tx) => {
      assertWriterAdmin(tx, c.get('principal'));
      return tx
        .update(domains)
        .set(input)
        .where(eq(domains.id, parseId(c.req.param('id'))))
        .returning()
        .get();
    });
    if (!row) throw httpError(404, 'Domaine introuvable');
    return c.json(domainsWithCounts(deps).find((d) => d.id === row.id));
  });

  app.delete('/domains/:id', requireAdmin, (c) => {
    const id = parseId(c.req.param('id'));
    const used = db.select({ n: count() }).from(links).where(eq(links.domainId, id)).get()?.n ?? 0;
    if (used > 0) throw httpError(409, 'Supprimez ou déplacez d’abord les liens de ce domaine');
    const res = db.transaction((tx) => {
      assertWriterAdmin(tx, c.get('principal'));
      return tx.delete(domains).where(eq(domains.id, id)).run();
    });
    if (res.changes === 0) throw httpError(404, 'Domaine introuvable');
    return c.json({ ok: true });
  });

  /* ---------------- stats ---------------- */
  app.get('/stats/summary', (c) => {
    const hideBots = c.req.query('hideBots') !== '0' && c.req.query('hideBots') !== 'false';
    return c.json(summary(db, deps.now(), hideBots));
  });

  app.get('/stats', (c) => {
    const parsed = statsQuerySchema.safeParse(c.req.query());
    if (!parsed.success) throw httpError(400, 'Paramètres de période invalides');
    return c.json(report(db, parsed.data));
  });

  /* ---------------- team (admin session) ---------------- */
  const team = new Hono<AppEnv>();
  team.use('*', requireAdminSession);

  team.get('/', (c) => c.json(db.select().from(users).orderBy(asc(users.id)).all().map(toUser)));

  team.post('/', async (c) => {
    const input = await parseJson(c, userInputSchema);
    const passwordHash = await hashPassword(input.password);
    const row = db.transaction((tx) => {
      assertActorAdmin(tx, c.get('principal'));
      if (tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get()) {
        throw httpError(409, 'Cet e-mail est déjà utilisé');
      }
      return tx
        .insert(users)
        .values({ email: input.email, name: input.name, role: input.role, passwordHash })
        .returning()
        .get();
    });
    return c.json(toUser(row), 201);
  });

  // Runs inside the write transaction: better-sqlite3 transactions are synchronous, so the
  // check and the write cannot interleave with another request.
  const assertAdminRemains = (tx: Pick<typeof db, 'select'>, id: number) => {
    const others =
      tx
        .select({ n: count() })
        .from(users)
        .where(and(eq(users.role, 'admin'), ne(users.id, id)))
        .get()?.n ?? 0;
    if (others === 0) throw httpError(409, 'Il doit rester au moins un administrateur');
  };

  team.patch('/:id', async (c) => {
    const id = parseId(c.req.param('id'));
    const input = await parseJson(c, userUpdateSchema);
    const passwordHash = input.password ? await hashPassword(input.password) : undefined;
    const updated = db.transaction((tx) => {
      assertActorAdmin(tx, c.get('principal'));
      const user = tx.select().from(users).where(eq(users.id, id)).get();
      if (!user) throw httpError(404, 'Utilisateur introuvable');
      if (input.role === 'editor' && user.role === 'admin') assertAdminRemains(tx, id);
      tx.update(users)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        })
        .where(eq(users.id, id))
        .run();
      // A reset password signs the user out everywhere.
      if (passwordHash) tx.delete(sessions).where(eq(sessions.userId, id)).run();
      return tx.select().from(users).where(eq(users.id, id)).get();
    });
    if (!updated) throw httpError(404, 'Utilisateur introuvable');
    return c.json(toUser(updated));
  });

  team.delete('/:id', (c) => {
    const id = parseId(c.req.param('id'));
    if (id === c.get('principal').userId)
      throw httpError(409, 'Vous ne pouvez pas supprimer votre propre compte');
    db.transaction((tx) => {
      assertActorAdmin(tx, c.get('principal'));
      const user = tx.select().from(users).where(eq(users.id, id)).get();
      if (!user) throw httpError(404, 'Utilisateur introuvable');
      if (user.role === 'admin') assertAdminRemains(tx, id);
      tx.delete(users).where(eq(users.id, id)).run();
    });
    return c.json({ ok: true });
  });

  app.route('/users', team);

  /* ---------------- API keys (admin session) ---------------- */
  const keys = new Hono<AppEnv>();
  keys.use('*', requireAdminSession);

  keys.get('/', (c) =>
    c.json(db.select().from(apiKeys).orderBy(asc(apiKeys.id)).all().map(toApiKey)),
  );

  keys.post('/', async (c) => {
    const { name } = await parseJson(c, apiKeyInputSchema);
    const key = `mlk_${randomToken(30)}`;
    const row = db.transaction((tx) => {
      assertActorAdmin(tx, c.get('principal'));
      return tx
        .insert(apiKeys)
        .values({
          name,
          prefix: key.slice(0, 10),
          keyHash: sha256(key),
          createdBy: c.get('principal').userId,
        })
        .returning()
        .get();
    });
    // The full key is only ever returned here.
    return c.json({ ...toApiKey(row), key }, 201);
  });

  keys.delete('/:id', (c) => {
    const res = db
      .update(apiKeys)
      .set({ revokedAt: deps.now() })
      .where(and(eq(apiKeys.id, parseId(c.req.param('id'))), isNull(apiKeys.revokedAt)))
      .run();
    if (res.changes === 0) throw httpError(404, 'Clé introuvable ou déjà révoquée');
    return c.json({ ok: true });
  });

  app.route('/api-keys', keys);

  /* ---------------- uploads ---------------- */
  app.route('/uploads', uploadRoutes(deps));

  return app;
}
