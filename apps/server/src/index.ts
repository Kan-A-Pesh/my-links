import { serve } from '@hono/node-server';
import { mkdirSync } from 'node:fs';
import { count } from 'drizzle-orm';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db/client';
import { users } from './db/schema';
import { openGeo } from './lib/geo';
import { hashPassword } from './lib/password';
import { cloudflareVerifier } from './lib/turnstile';

const config = loadConfig();
mkdirSync(config.dataDir, { recursive: true });
mkdirSync(config.uploadsDir, { recursive: true });

const { db, sqlite } = openDatabase(config.databaseFile);
const geo = await openGeo(config.geoDatabase);

// First start: create the initial admin from ADMIN_EMAIL / ADMIN_PASSWORD.
const userCount = db.select({ n: count() }).from(users).get()?.n ?? 0;
if (userCount === 0) {
  if (config.bootstrapAdmin) {
    const { email, password, name } = config.bootstrapAdmin;
    db.insert(users)
      .values({ email, name, role: 'admin', passwordHash: await hashPassword(password) })
      .run();
    console.log(`[boot] administrateur initial créé : ${email}`);
  } else {
    console.warn(
      '[boot] aucun utilisateur : définissez ADMIN_EMAIL et ADMIN_PASSWORD puis redémarrez',
    );
  }
}

if (!config.turnstile) {
  console.warn('[boot] Turnstile non configuré : les liens protégés resteront verrouillés');
} else if (config.turnstile.testMode) {
  console.warn(
    '[boot] Turnstile en mode test (clés Cloudflare de test) : la protection est inactive',
  );
}

const app = createApp({
  db,
  config,
  turnstile: config.turnstile ? cloudflareVerifier(config.turnstile.secretKey) : null,
  geo: geo.lookup,
  geoLoaded: geo.loaded,
  now: Date.now,
});

const server = serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`[boot] my-links ${config.version} sur :${info.port} (admin : ${config.adminHost})`);
});

function shutdown() {
  server.close(() => {
    sqlite.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
