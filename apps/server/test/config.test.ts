import { describe, expect, it } from 'vitest';
import { loadConfig, TURNSTILE_TEST_KEYS } from '../src/config';

const prod = { NODE_ENV: 'production', APP_SECRET: 'x'.repeat(40) };

describe('config', () => {
  it('refuses Cloudflare test keys in production', () => {
    expect(() =>
      loadConfig({
        ...prod,
        TURNSTILE_SITE_KEY: TURNSTILE_TEST_KEYS.siteKey,
        TURNSTILE_SECRET_KEY: 'real-secret',
      }),
    ).toThrow(/clés de test/);
    expect(() =>
      loadConfig({
        ...prod,
        TURNSTILE_SITE_KEY: '0x4AAAAreal',
        TURNSTILE_SECRET_KEY: TURNSTILE_TEST_KEYS.secretKey,
      }),
    ).toThrow(/clés de test/);
  });

  it('keeps protection locked in production without keys, and real keys are not test mode', () => {
    expect(loadConfig(prod).turnstile).toBeNull();
    const cfg = loadConfig({
      ...prod,
      TURNSTILE_SITE_KEY: '0x4AAAAreal',
      TURNSTILE_SECRET_KEY: '0x4AAAAsecret',
    });
    expect(cfg.turnstile?.testMode).toBe(false);
  });

  it('uses test keys automatically outside production only', () => {
    expect(loadConfig({ NODE_ENV: 'development' }).turnstile?.testMode).toBe(true);
  });
});
