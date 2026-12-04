import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const now = sql`(unixepoch() * 1000)`;

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'editor'] }).notNull(),
  totpSecret: text('totp_secret'),
  totpEnabled: integer('totp_enabled', { mode: 'boolean' }).notNull().default(false),
  /** Last accepted TOTP time step: a code is accepted once (RFC 6238 §5.2). */
  totpLastStep: integer('totp_last_step'),
  createdAt: integer('created_at').notNull().default(now),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(), // sha256 of the cookie token
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull().default(now),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const backupCodes = sqliteTable(
  'backup_codes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    usedAt: integer('used_at'),
  },
  (t) => [index('backup_codes_user_idx').on(t.userId)],
);

export const apiKeys = sqliteTable('api_keys', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at').notNull().default(now),
  lastUsedAt: integer('last_used_at'),
  revokedAt: integer('revoked_at'),
});

export const domains = sqliteTable('domains', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  hostname: text('hostname').notNull().unique(),
  rootRedirect: text('root_redirect'),
  notFoundRedirect: text('not_found_redirect'),
  createdAt: integer('created_at').notNull().default(now),
});

export const groups = sqliteTable('groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
});

export const links = sqliteTable(
  'links',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    domainId: integer('domain_id')
      .notNull()
      .references(() => domains.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    type: text('type', { enum: ['landing', 'direct'] }).notNull(),
    title: text('title').notNull().default(''),
    note: text('note').notNull().default(''),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    groupId: integer('group_id').references(() => groups.id, { onDelete: 'set null' }),
    position: integer('position').notNull().default(0),
    protected: integer('protected', { mode: 'boolean' }).notNull().default(true),
    targetUrl: text('target_url'),
    geoMode: text('geo_mode', { enum: ['off', 'allow', 'block'] })
      .notNull()
      .default('off'),
    geoCountries: text('geo_countries').notNull().default('[]'),
    geoFallbackUrl: text('geo_fallback_url'),
    passwordHash: text('password_hash'),
    metaTitle: text('meta_title').notNull().default(''),
    metaDescription: text('meta_description').notNull().default(''),
    metaImage: text('meta_image'),
    landing: text('landing').notNull().default('{}'),
    createdAt: integer('created_at').notNull().default(now),
    updatedAt: integer('updated_at').notNull().default(now),
  },
  (t) => [uniqueIndex('links_domain_slug_idx').on(t.domainId, t.slug)],
);

export const buttons = sqliteTable(
  'buttons',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    linkId: integer('link_id')
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    url: text('url').notNull(),
    thumbnail: text('thumbnail'),
    visible: integer('visible', { mode: 'boolean' }).notNull().default(true),
    protected: integer('protected', { mode: 'boolean' }).notNull().default(true),
    utm: text('utm').notNull().default('{}'),
    params: text('params').notNull().default('[]'),
    position: integer('position').notNull().default(0),
  },
  (t) => [index('buttons_link_idx').on(t.linkId)],
);

export const socials = sqliteTable(
  'socials',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    linkId: integer('link_id')
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    network: text('network').notNull(),
    url: text('url').notNull(),
    protected: integer('protected', { mode: 'boolean' }).notNull().default(true),
    position: integer('position').notNull().default(0),
  },
  (t) => [index('socials_link_idx').on(t.linkId)],
);

export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    linkId: integer('link_id')
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    buttonId: integer('button_id'),
    type: text('type', { enum: ['visit', 'click', 'blocked'] }).notNull(),
    ts: integer('ts').notNull(),
    day: text('day').notNull(),
    country: text('country'),
    referer: text('referer'),
    device: text('device').notNull().default('other'),
    isBot: integer('is_bot', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('events_link_day_idx').on(t.linkId, t.day), index('events_day_idx').on(t.day)],
);

/** Instance-wide key/value settings (e.g. `brand_name`). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
