import { isbot } from 'isbot';
import { UAParser } from 'ua-parser-js';

export type Device = 'mobile' | 'tablet' | 'desktop' | 'other';

export function detectBot(userAgent: string | undefined): boolean {
  if (!userAgent) return true;
  return isbot(userAgent);
}

export function detectDevice(userAgent: string | undefined): Device {
  if (!userAgent) return 'other';
  const type = new UAParser(userAgent).getDevice().type;
  if (type === 'mobile') return 'mobile';
  if (type === 'tablet') return 'tablet';
  if (type === undefined) return 'desktop';
  return 'other';
}

export function refererHost(referer: string | undefined): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}
