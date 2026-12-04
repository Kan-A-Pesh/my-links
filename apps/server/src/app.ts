import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import { eq } from 'drizzle-orm';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import type { AppEnv, Deps } from './context';
import { domains } from './db/schema';
import { requestHost } from './lib/request';
import { apiRoutes } from './routes/api';
import { authRoutes } from './routes/auth';
import { mcpRoutes } from './routes/mcp';
import { publicRoutes } from './routes/public';

function onError(err: Error, c: Context): Response {
  if (err instanceof HTTPException) return err.getResponse();
  console.error('[app] unhandled error', err);
  return c.json({ error: 'Erreur interne' }, 500);
}

export function createApp(deps: Deps) {
  const { config } = deps;

  /* ---------- admin host: SPA + API + MCP ---------- */
  const admin = new Hono<AppEnv>();
  admin.onError(onError);
  admin.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'same-origin');
  });
  // JSON bodies are small; uploads carry their own, larger limit.
  const jsonLimit = bodyLimit({
    maxSize: 1024 * 1024,
    onError: (c) => c.json({ error: 'Requête trop volumineuse' }, 413),
  });
  admin.use('/api/v1/*', (c, next) =>
    c.req.path === '/api/v1/uploads' ? next() : jsonLimit(c, next),
  );
  admin.use('/mcp', jsonLimit);
  admin.route('/api/v1/auth', authRoutes(deps));
  admin.route('/api/v1', apiRoutes(deps));
  admin.route('/mcp', mcpRoutes(deps));
  // JSON 404 for the REST namespace only: /api is also an admin page (API & MCP).
  admin.all('/api/v1/*', (c) => c.json({ error: 'Introuvable' }, 404));
  if (config.adminDist && existsSync(config.adminDist)) {
    const dist = config.adminDist;
    admin.use(
      '/assets/*',
      serveStatic({
        root: dist,
        onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
      }),
    );
    admin.use('*', serveStatic({ root: dist }));
    // SPA fallback.
    admin.get(
      '*',
      serveStatic({
        path: join(dist, 'index.html'),
        onFound: (_p, c) => c.header('Cache-Control', 'no-cache'),
      }),
    );
  } else {
    admin.get('/', (c) => c.text('my-links API — admin non compilé (ADMIN_DIST)'));
  }

  /* ---------- link domains ---------- */
  const pub = publicRoutes(deps);
  pub.onError(onError);

  /* ---------- root ---------- */
  const app = new Hono();
  app.onError(onError);

  // Technical routes start with "_", which link slugs cannot, so they never shadow a link.
  app.get('/_healthz', (c) => c.json({ ok: true }));

  // Caddy on-demand TLS: a certificate is only issued for declared hostnames.
  app.get('/_internal/tls-check', (c) => {
    const domain = (c.req.query('domain') ?? '').toLowerCase();
    if (!domain) return c.text('missing domain', 400);
    if (domain === config.adminHost) return c.text('ok');
    const known = deps.db
      .select({ id: domains.id })
      .from(domains)
      .where(eq(domains.hostname, domain))
      .get();
    return known ? c.text('ok') : c.text('unknown', 404);
  });

  // Uploaded media, on every host (landing pages reference /_u/… on their own domain).
  app.get(
    '/_u/:name{[A-Za-z0-9_-]+\\.[a-z0-9]+}',
    serveStatic({
      root: config.uploadsDir,
      rewriteRequestPath: (p) => p.replace(/^\/_u/, ''),
      onFound: (_p, c) => {
        c.header('Cache-Control', 'public, max-age=31536000, immutable');
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('Content-Security-Policy', "default-src 'none'");
      },
    }),
  );
  app.get('/_u/*', (c) => c.text('Introuvable', 404));

  app.all('*', (c) =>
    requestHost(c) === config.adminHost
      ? admin.fetch(c.req.raw, c.env)
      : pub.fetch(c.req.raw, c.env),
  );

  return app;
}
