import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

export const ROLES = ['admin', 'editor'] as const;
export type Role = (typeof ROLES)[number];

export const LINK_TYPES = ['landing', 'direct'] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const GEO_MODES = ['off', 'allow', 'block'] as const;
export type GeoMode = (typeof GEO_MODES)[number];

export const SOCIAL_NETWORKS = [
  'instagram',
  'tiktok',
  'telegram',
  'x',
  'youtube',
  'snapchat',
  'facebook',
  'threads',
  'twitch',
  'discord',
  'onlyfans',
  'fansly',
  'spotify',
  'email',
  'website',
] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

export const SOCIAL_LABELS: Record<SocialNetwork, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  telegram: 'Telegram',
  x: 'X',
  youtube: 'YouTube',
  snapchat: 'Snapchat',
  facebook: 'Facebook',
  threads: 'Threads',
  twitch: 'Twitch',
  discord: 'Discord',
  onlyfans: 'OnlyFans',
  fansly: 'Fansly',
  spotify: 'Spotify',
  email: 'E-mail',
  website: 'Site web',
};

export const BACKGROUND_TYPES = ['color', 'gradient', 'image', 'video'] as const;

/* ------------------------------------------------------------------ */
/* Primitives                                                         */
/* ------------------------------------------------------------------ */

/** Absolute http(s) URL. Other schemes (javascript:, data:…) are rejected. */
export const httpUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL http(s) invalide')
  // Stored in canonical form ("https:exemple.com" becomes "https://exemple.com/"), so
  // what was validated is exactly what is later sent as a redirect Location.
  .transform((v) => new URL(v).href);

/** Destination of a social icon / button: http(s) URL or mailto:. */
export const destinationUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:';
    } catch {
      return false;
    }
  }, 'URL invalide (http, https ou mailto)')
  .transform((v) => new URL(v).href);

/** Uploaded file path (/_u/<name>) or absolute http(s) URL. */
export const mediaUrl = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (v) => /^\/_u\/[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(v) || httpUrl.safeParse(v).success,
    'Média invalide',
  );

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hexadécimale attendue');

export const slug = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'Lettres, chiffres, - et _ uniquement');

export const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(
    /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Nom de domaine invalide',
  );

export const countryCode = z.string().regex(/^[A-Z]{2}$/);

/* ------------------------------------------------------------------ */
/* Landing page settings                                              */
/* ------------------------------------------------------------------ */

export const backgroundSchema = z.object({
  type: z.enum(BACKGROUND_TYPES).default('gradient'),
  color: hexColor.default('#0f1535'),
  color2: hexColor.default('#5b21b6'),
  angle: z.number().int().min(0).max(360).default(160),
  media: mediaUrl.nullable().default(null),
  blur: z.number().int().min(0).max(40).default(0),
});

export const landingSchema = z.object({
  name: z.string().trim().max(80).default(''),
  bio: z.string().trim().max(500).default(''),
  avatar: mediaUrl.nullable().default(null),
  verified: z.boolean().default(false),
  background: backgroundSchema.default(backgroundSchema.parse({})),
  buttonColor: hexColor.default('#7c3aed'),
  buttonTextColor: hexColor.default('#ffffff'),
  textColor: hexColor.default('#ffffff'),
  sensitiveWarning: z.boolean().default(false),
});
export type Landing = z.infer<typeof landingSchema>;

/* ------------------------------------------------------------------ */
/* Buttons & socials                                                  */
/* ------------------------------------------------------------------ */

export const utmSchema = z.object({
  source: z.string().trim().max(100).default(''),
  medium: z.string().trim().max(100).default(''),
  campaign: z.string().trim().max(100).default(''),
  term: z.string().trim().max(100).default(''),
  content: z.string().trim().max(100).default(''),
});
export type Utm = z.infer<typeof utmSchema>;

export const paramSchema = z.object({
  key: z.string().trim().min(1).max(100),
  value: z.string().trim().max(500),
});

export const buttonInputSchema = z.object({
  id: z.number().int().positive().optional(),
  label: z.string().trim().min(1).max(120),
  url: destinationUrl,
  thumbnail: mediaUrl.nullable().default(null),
  visible: z.boolean().default(true),
  protected: z.boolean().default(true),
  utm: utmSchema.default(utmSchema.parse({})),
  params: z.array(paramSchema).max(20).default([]),
});
export type ButtonInput = z.input<typeof buttonInputSchema>;

export const socialInputSchema = z.object({
  id: z.number().int().positive().optional(),
  network: z.enum(SOCIAL_NETWORKS),
  url: destinationUrl,
  protected: z.boolean().default(true),
});
export type SocialInput = z.input<typeof socialInputSchema>;

/* ------------------------------------------------------------------ */
/* Links                                                              */
/* ------------------------------------------------------------------ */

const linkBase = z.object({
  domainId: z.number().int().positive(),
  slug,
  type: z.enum(LINK_TYPES),
  title: z.string().trim().max(120).default(''),
  note: z.string().trim().max(2000).default(''),
  enabled: z.boolean().default(true),
  groupId: z.number().int().positive().nullable().default(null),
  protected: z.boolean().default(true),
  targetUrl: httpUrl.nullable().default(null),
  geoMode: z.enum(GEO_MODES).default('off'),
  geoCountries: z.array(countryCode).max(250).default([]),
  geoFallbackUrl: httpUrl.nullable().default(null),
  /** undefined = unchanged, null = remove, string = set */
  password: z.string().min(4).max(200).nullable().optional(),
  metaTitle: z.string().trim().max(200).default(''),
  metaDescription: z.string().trim().max(500).default(''),
  metaImage: mediaUrl.nullable().default(null),
  landing: landingSchema.default(landingSchema.parse({})),
  buttons: z.array(buttonInputSchema).max(100).default([]),
  socials: z.array(socialInputSchema).max(30).default([]),
});

function refineLink(v: z.infer<typeof linkBase>, ctx: z.RefinementCtx) {
  if (v.type === 'direct' && !v.targetUrl) {
    ctx.addIssue({ code: 'custom', path: ['targetUrl'], message: 'URL de destination requise' });
  }
  if (v.geoMode !== 'off' && v.geoCountries.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['geoCountries'],
      message: 'Choisissez au moins un pays',
    });
  }
}

export const linkInputSchema = linkBase.superRefine(refineLink);
export type LinkInput = z.input<typeof linkInputSchema>;
export type LinkInputParsed = z.infer<typeof linkInputSchema>;

export interface Button {
  id: number;
  label: string;
  url: string;
  thumbnail: string | null;
  visible: boolean;
  protected: boolean;
  utm: Utm;
  params: { key: string; value: string }[];
  position: number;
}

export interface Social {
  id: number;
  network: SocialNetwork;
  url: string;
  protected: boolean;
  position: number;
}

export interface Link {
  id: number;
  domainId: number;
  hostname: string;
  slug: string;
  type: LinkType;
  title: string;
  note: string;
  enabled: boolean;
  groupId: number | null;
  position: number;
  protected: boolean;
  targetUrl: string | null;
  geoMode: GeoMode;
  geoCountries: string[];
  geoFallbackUrl: string | null;
  hasPassword: boolean;
  metaTitle: string;
  metaDescription: string;
  metaImage: string | null;
  landing: Landing;
  buttons: Button[];
  socials: Social[];
  createdAt: number;
  updatedAt: number;
}

export const reorderSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.number().int().positive(),
        groupId: z.number().int().positive().nullable(),
        position: z.number().int().min(0),
      }),
    )
    .max(5000),
});

/* ------------------------------------------------------------------ */
/* Groups, domains, users, keys                                       */
/* ------------------------------------------------------------------ */

export const groupInputSchema = z.object({ name: z.string().trim().min(1).max(80) });
export interface Group {
  id: number;
  name: string;
  position: number;
}
export const groupReorderSchema = z.object({ ids: z.array(z.number().int().positive()).max(1000) });

export const domainInputSchema = z.object({
  hostname,
  rootRedirect: httpUrl.nullable().default(null),
  notFoundRedirect: httpUrl.nullable().default(null),
});
export const domainUpdateSchema = domainInputSchema.omit({ hostname: true });
export interface Domain {
  id: number;
  hostname: string;
  rootRedirect: string | null;
  notFoundRedirect: string | null;
  createdAt: number;
  linkCount: number;
}

export const password = z.string().min(10, '10 caractères minimum').max(200);

export const userInputSchema = z.object({
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()),
  name: z.string().trim().min(1).max(80),
  role: z.enum(ROLES),
  password,
});
export const userUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(ROLES).optional(),
  password: password.optional(),
});
export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  totpEnabled: boolean;
  createdAt: number;
}

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().max(200),
});
export const totpLoginSchema = z.object({
  ticket: z.string().max(500),
  code: z.string().trim().max(20),
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().max(200),
  newPassword: password,
});
export const profileSchema = z.object({ name: z.string().trim().min(1).max(80) });
export const totpConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});
export const totpDisableSchema = z.object({ password: z.string().max(200) });

export const apiKeyInputSchema = z.object({ name: z.string().trim().min(1).max(80) });
export interface ApiKey {
  id: number;
  name: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

/* ------------------------------------------------------------------ */
/* Stats                                                              */
/* ------------------------------------------------------------------ */

export const statsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  linkId: z.coerce.number().int().positive().optional(),
  groupId: z.coerce.number().int().positive().optional(),
  hideBots: z
    .enum(['0', '1', 'true', 'false'])
    .default('1')
    .transform((v) => v === '1' || v === 'true'),
});

export interface StatsSummary {
  activeLinks: number;
  visitsMonth: number;
  visitsTotal: number;
  blockedMonth: number;
}

export interface StatsSeriesPoint {
  day: string;
  visits: number;
  clicks: number;
  blocked: number;
}

export interface StatsBreakdown {
  key: string;
  count: number;
}

export interface StatsReport {
  series: StatsSeriesPoint[];
  perLink: { linkId: number; label: string; visits: number; clicks: number; blocked: number }[];
  countries: StatsBreakdown[];
  referers: StatsBreakdown[];
  devices: StatsBreakdown[];
  totals: { visits: number; clicks: number; blocked: number };
}

export interface SystemStatus {
  turnstileConfigured: boolean;
  turnstileTestMode: boolean;
  geoDatabase: boolean;
  adminHost: string;
  version: string;
}

/** Name shown in the admin (sidebar, login, tab title), 2FA apps and MCP clients. Never public. */
export const DEFAULT_BRAND_NAME = 'Mes liens';
export const brandingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    // The name is the issuer of authenticator entries: a colon would split it from the
    // account in the otpauth:// label.
    .refine((v) => !v.includes(':'), 'Le nom ne peut pas contenir « : »'),
});
export interface Branding {
  name: string;
}

export interface Me {
  id: number;
  email: string;
  name: string;
  role: Role;
  totpEnabled: boolean;
}
