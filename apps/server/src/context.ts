import type { Role } from '@my-links/shared';
import type { Config } from './config';
import type { DB } from './db/client';
import type { GeoLookup } from './lib/geo';
import type { TurnstileVerifier } from './lib/turnstile';

export interface Deps {
  db: DB;
  config: Config;
  /** null when Turnstile is not configured (production without keys): protected links stay locked. */
  turnstile: TurnstileVerifier | null;
  geo: GeoLookup;
  geoLoaded: boolean;
  now: () => number;
}

export interface Principal {
  kind: 'session' | 'apikey';
  userId: number | null;
  role: Role;
  apiKeyId: number | null;
  sessionId: string | null;
}

export type AppEnv = { Variables: { principal: Principal } };
