import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';

/** Hostname of the request, lowercased, without port. */
export function requestHost(c: Context): string {
  const host = c.req.header('host') ?? new URL(c.req.url).host;
  return host.replace(/:\d+$/, '').toLowerCase();
}

/**
 * Client IP. Behind Caddy (TRUST_PROXY=true) the right-most X-Forwarded-For entry is the
 * address Caddy saw; left-most entries are client-controlled and never trusted.
 */
export function clientIp(c: Context, trustProxy: boolean): string | null {
  if (trustProxy) {
    const xff = c.req.header('x-forwarded-for');
    if (xff) {
      const parts = xff
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const last = parts[parts.length - 1];
      if (last) return last.replace(/^::ffff:/, '');
    }
  }
  try {
    const addr = getConnInfo(c).remote.address;
    return addr ? addr.replace(/^::ffff:/, '') : null;
  } catch {
    return null;
  }
}

export function dayOf(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}
