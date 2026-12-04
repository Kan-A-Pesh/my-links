import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema';
import { matchTotp } from '../src/lib/totp';
import { TOTP, Secret } from 'otpauth';
import { json, PASSWORD, setup } from './helpers';

function totpNow(secret: string, at: number) {
  return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: at,
  });
}

describe('authentication', () => {
  it('logs in, exposes /me and logs out', async () => {
    const h = await setup();
    const cookie = await h.login();
    const me = await json(await h.admin('/api/v1/auth/me', { cookie }));
    expect(me).toMatchObject({ email: 'owner@test.dev', role: 'admin', totpEnabled: false });
    await h.admin('/api/v1/auth/logout', { cookie, method: 'POST' });
    expect((await h.admin('/api/v1/auth/me', { cookie })).status).toBe(401);
  });

  it('rejects wrong passwords and locks the account after 5 failures', async () => {
    const h = await setup();
    for (let i = 0; i < 5; i++) {
      const r = await h.admin('/api/v1/auth/login', {
        json: { email: 'owner@test.dev', password: 'wrong' },
      });
      expect(r.status).toBe(401);
    }
    const locked = await h.admin('/api/v1/auth/login', {
      json: { email: 'owner@test.dev', password: PASSWORD },
    });
    expect(locked.status).toBe(429);
    h.clock.now += 16 * 60_000;
    expect(
      (
        await h.admin('/api/v1/auth/login', {
          json: { email: 'owner@test.dev', password: PASSWORD },
        })
      ).status,
    ).toBe(200);
  });

  it('counts parallel login attempts before checking the password', async () => {
    const h = await setup();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        h.admin('/api/v1/auth/login', { json: { email: 'owner@test.dev', password: 'wrong' } }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(3);
  });

  it('does not spend the account quota on requests already refused by IP', async () => {
    const h = await setup();
    const from = (ip: string, email: string, password: string) =>
      h.admin('/api/v1/auth/login', {
        json: { email, password },
        headers: { 'x-forwarded-for': ip },
      });
    for (let i = 0; i < 20; i++) await from('198.51.100.1', `nobody${i}@test.dev`, 'wrong');
    for (let i = 0; i < 6; i++) {
      expect((await from('198.51.100.1', 'owner@test.dev', 'wrong')).status).toBe(429);
    }
    expect((await from('198.51.100.2', 'owner@test.dev', PASSWORD)).status).toBe(200);
  });

  it('enables two-factor only for the secret the code was generated from', async () => {
    const h = await setup();
    const cookie = await h.login();
    const first = await json(await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }));
    const second = await json(await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }));
    const stale = await h.admin('/api/v1/auth/totp/confirm', {
      cookie,
      json: { code: totpNow(first.secret, h.clock.now) },
    });
    expect(stale.status).toBe(400);
    const me = await json(await h.admin('/api/v1/auth/me', { cookie }));
    expect(me.totpEnabled).toBe(false);
    const ok = await h.admin('/api/v1/auth/totp/confirm', {
      cookie,
      json: { code: totpNow(second.secret, h.clock.now) },
    });
    expect(ok.status).toBe(200);
  });

  it('lets only one of two concurrent password changes win', async () => {
    const h = await setup();
    const a = await h.login();
    const b = await h.login();
    const [ra, rb] = await Promise.all([
      h.admin('/api/v1/auth/password', {
        cookie: a,
        json: { currentPassword: PASSWORD, newPassword: 'first-new-password' },
      }),
      h.admin('/api/v1/auth/password', {
        cookie: b,
        json: { currentPassword: PASSWORD, newPassword: 'second-new-password' },
      }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
  });

  it('stores destinations in canonical form', async () => {
    const h = await setup();
    const cookie = await h.login();
    const link = await json(
      await h.admin('/api/v1/links', {
        cookie,
        json: {
          domainId: h.domainId,
          slug: 'c',
          type: 'direct',
          protected: false,
          targetUrl: 'https:example.com/x',
        },
      }),
    );
    expect(link.targetUrl).toBe('https://example.com/x');
    const res = await h.pub('/c');
    expect(res.headers.get('location')).toBe('https://example.com/x');
  });

  it('requires the current password to regenerate recovery codes', async () => {
    const h = await setup();
    const cookie = await h.login();
    const setupRes = await json(
      await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }),
    );
    await h.admin('/api/v1/auth/totp/confirm', {
      cookie,
      json: { code: totpNow(setupRes.secret, h.clock.now) },
    });
    expect((await h.admin('/api/v1/auth/totp/backup-codes', { cookie, json: {} })).status).toBe(
      400,
    );
    expect(
      (await h.admin('/api/v1/auth/totp/backup-codes', { cookie, json: { password: 'wrong' } }))
        .status,
    ).toBe(400);
    const ok = await h.admin('/api/v1/auth/totp/backup-codes', {
      cookie,
      json: { password: PASSWORD },
    });
    expect(ok.status).toBe(200);
    expect((await json(ok)).backupCodes).toHaveLength(10);
  });

  it('refuses a cross-origin logout and keeps the session', async () => {
    const h = await setup();
    const cookie = await h.login();
    const res = await h.admin('/api/v1/auth/logout', {
      cookie,
      method: 'POST',
      headers: { origin: 'https://evil.test' },
    });
    expect(res.status).toBe(403);
    expect((await h.admin('/api/v1/auth/me', { cookie })).status).toBe(200);
    expect((await h.admin('/api/v1/auth/logout', { method: 'POST' })).status).toBe(200);
  });

  it('refuses to sign in from another origin, port included', async () => {
    const h = await setup();
    const body = { email: 'owner@test.dev', password: PASSWORD };
    for (const origin of ['https://evil.test', 'https://admin.test:8443', 'http://admin.test']) {
      const res = await h.admin('/api/v1/auth/login', { json: body, headers: { origin } });
      expect(res.status).toBe(403);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
    const noOrigin = await h.app.request('http://admin.test/api/v1/auth/login', {
      method: 'POST',
      headers: { host: 'admin.test', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(noOrigin.status).toBe(403);
    const cookie = await h.login();
    const write = await h.admin('/api/v1/groups', {
      cookie,
      json: { name: 'x' },
      headers: { origin: 'https://admin.test:8443' },
    });
    expect(write.status).toBe(403);
  });

  it('drops a team write whose admin was demoted while it was being processed', async () => {
    const h = await setup();
    await h.createUser('second@test.dev', 'admin');
    const targetId = await h.createUser('target@test.dev', 'editor');
    const owner = await h.login();
    const second = await h.login('second@test.dev');
    const me = await json(await h.admin('/api/v1/auth/me', { cookie: owner }));
    // The owner's reset hashes a password (slow) while the second admin demotes the owner.
    const [reset, demote] = await Promise.all([
      h.admin(`/api/v1/users/${targetId}`, {
        cookie: owner,
        method: 'PATCH',
        json: { password: 'brand-new-password' },
      }),
      h.admin(`/api/v1/users/${me.id}`, {
        cookie: second,
        method: 'PATCH',
        json: { role: 'editor' },
      }),
    ]);
    expect(demote.status).toBe(200);
    expect(reset.status).toBe(403);
    expect(
      (
        await h.admin('/api/v1/auth/login', {
          json: { email: 'target@test.dev', password: PASSWORD },
        })
      ).status,
    ).toBe(200);
  });

  it('refuses to mint an API key for an admin demoted while the request was in flight', async () => {
    const h = await setup();
    await h.createUser('second@test.dev', 'admin');
    const owner = await h.login();
    const second = await h.login('second@test.dev');
    const me = await json(await h.admin('/api/v1/auth/me', { cookie: owner }));
    await h.admin(`/api/v1/users/${me.id}`, {
      cookie: second,
      method: 'PATCH',
      json: { role: 'editor' },
    });
    expect(
      (await h.admin('/api/v1/api-keys', { cookie: owner, json: { name: 'late' } })).status,
    ).toBe(403);
    const keys = await json(await h.admin('/api/v1/api-keys', { cookie: second }));
    expect(keys).toHaveLength(0);
  });

  it('lets API keys write domains while active, and editors never', async () => {
    const h = await setup();
    const cookie = await h.login();
    const { key, id } = await json(
      await h.admin('/api/v1/api-keys', { cookie, json: { name: 'k' } }),
    );
    const bearer = { authorization: `Bearer ${key}` };
    expect(
      (await h.admin('/api/v1/domains', { headers: bearer, json: { hostname: 'k.test' } })).status,
    ).toBe(201);
    await h.admin(`/api/v1/api-keys/${id}`, { cookie, method: 'DELETE' });
    expect(
      (await h.admin('/api/v1/domains', { headers: bearer, json: { hostname: 'k2.test' } })).status,
    ).toBe(401);
  });

  it('rejects oversized JSON bodies before parsing them', async () => {
    const h = await setup();
    const res = await h.admin('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(2 * 1024 * 1024) }),
    });
    expect(res.status).toBe(413);
  });

  it('invalidates a pending two-factor login when the password changes', async () => {
    const h = await setup();
    const cookie = await h.login();
    const setupRes = await json(
      await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }),
    );
    await h.admin('/api/v1/auth/totp/confirm', {
      cookie,
      json: { code: totpNow(setupRes.secret, h.clock.now) },
    });
    const step1 = await json(
      await h.admin('/api/v1/auth/login', {
        json: { email: 'owner@test.dev', password: PASSWORD },
      }),
    );
    await h.admin('/api/v1/auth/password', {
      cookie,
      json: { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' },
    });
    const res = await h.admin('/api/v1/auth/login/totp', {
      json: { ticket: step1.ticket, code: totpNow(setupRes.secret, h.clock.now) },
    });
    expect(res.status).toBe(401);
  });

  it('rejects cookie-authenticated writes from another origin (CSRF)', async () => {
    const h = await setup();
    const cookie = await h.login();
    const res = await h.admin('/api/v1/groups', {
      cookie,
      json: { name: 'x' },
      headers: { origin: 'https://evil.test' },
    });
    expect(res.status).toBe(403);
  });

  it('enrolls TOTP, then requires a code (or a single-use backup code) at login', async () => {
    const h = await setup();
    const cookie = await h.login();
    const setupRes = await json(
      await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }),
    );
    expect(setupRes.qr).toMatch(/^data:image\/png;base64,/);
    expect(
      (await h.admin('/api/v1/auth/totp/confirm', { cookie, json: { code: '000000' } })).status,
    ).toBe(400);
    const confirm = await h.admin('/api/v1/auth/totp/confirm', {
      cookie,
      json: { code: totpNow(setupRes.secret, h.clock.now) },
    });
    const { backupCodes } = (await json(confirm)) as { backupCodes: string[] };
    expect(backupCodes).toHaveLength(10);

    // The enrollment code is spent: logging in needs the next one.
    h.clock.now += 30_000;
    const step1 = await json(
      await h.admin('/api/v1/auth/login', {
        json: { email: 'owner@test.dev', password: PASSWORD },
      }),
    );
    expect(step1.totpRequired).toBe(true);
    expect(
      (await h.admin('/api/v1/auth/login/totp', { json: { ticket: step1.ticket, code: '123456' } }))
        .status,
    ).toBe(401);
    const ok = await h.admin('/api/v1/auth/login/totp', {
      json: { ticket: step1.ticket, code: totpNow(setupRes.secret, h.clock.now) },
    });
    expect(ok.status).toBe(200);
    const replay = await h.admin('/api/v1/auth/login/totp', {
      json: { ticket: step1.ticket, code: totpNow(setupRes.secret, h.clock.now) },
    });
    expect(replay.status).toBe(401);

    const code = backupCodes[0] ?? '';
    expect(
      (
        await h.admin('/api/v1/auth/login/totp', {
          json: { ticket: step1.ticket, code: code.toUpperCase() },
        })
      ).status,
    ).toBe(200);
    expect(
      (await h.admin('/api/v1/auth/login/totp', { json: { ticket: step1.ticket, code } })).status,
    ).toBe(401);

    h.clock.now += 6 * 60_000;
    const expired = await h.admin('/api/v1/auth/login/totp', {
      json: { ticket: step1.ticket, code: totpNow(setupRes.secret, h.clock.now) },
    });
    expect(expired.status).toBe(401);
    const user = h.db.select().from(users).where(eq(users.email, 'owner@test.dev')).get();
    expect(
      user?.totpSecret &&
        matchTotp(user.totpSecret, totpNow(user.totpSecret, h.clock.now), h.clock.now) !== null,
    ).toBe(true);
  });

  it('changes the password and signs out other sessions', async () => {
    const h = await setup();
    const a = await h.login();
    const b = await h.login();
    const res = await h.admin('/api/v1/auth/password', {
      cookie: a,
      json: { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' },
    });
    expect(res.status).toBe(200);
    expect((await h.admin('/api/v1/auth/me', { cookie: a })).status).toBe(200);
    expect((await h.admin('/api/v1/auth/me', { cookie: b })).status).toBe(401);
  });
});

describe('roles and API keys', () => {
  it('limits editors to links, groups, pages and stats', async () => {
    const h = await setup();
    await h.createUser('ed@test.dev', 'editor');
    const ed = await h.login('ed@test.dev');
    expect((await h.admin('/api/v1/links', { cookie: ed })).status).toBe(200);
    expect((await h.admin('/api/v1/groups', { cookie: ed, json: { name: 'G' } })).status).toBe(201);
    expect((await h.admin('/api/v1/domains', { cookie: ed })).status).toBe(200);
    expect(
      (await h.admin('/api/v1/domains', { cookie: ed, json: { hostname: 'new.test' } })).status,
    ).toBe(403);
    expect((await h.admin('/api/v1/users', { cookie: ed })).status).toBe(403);
    expect((await h.admin('/api/v1/api-keys', { cookie: ed })).status).toBe(403);
    expect(
      (await h.admin('/api/v1/stats?from=2026-06-01&to=2026-06-15', { cookie: ed })).status,
    ).toBe(200);
  });

  it('keeps at least one admin and forbids self-deletion', async () => {
    const h = await setup();
    const cookie = await h.login();
    const me = await json(await h.admin('/api/v1/auth/me', { cookie }));
    expect(
      (
        await h.admin(`/api/v1/users/${me.id}`, {
          cookie,
          method: 'PATCH',
          json: { role: 'editor' },
        })
      ).status,
    ).toBe(409);
    expect((await h.admin(`/api/v1/users/${me.id}`, { cookie, method: 'DELETE' })).status).toBe(
      409,
    );
    const created = await h.admin('/api/v1/users', {
      cookie,
      json: { email: 'n@test.dev', name: 'N', role: 'editor', password: 'long-enough-pw' },
    });
    expect(created.status).toBe(201);
    expect(
      (
        await h.admin('/api/v1/users', {
          cookie,
          json: { email: 'n@test.dev', name: 'N', role: 'editor', password: 'long-enough-pw' },
        })
      ).status,
    ).toBe(409);
  });

  it('creates, uses and revokes API keys; keys cannot manage the team', async () => {
    const h = await setup();
    const cookie = await h.login();
    const created = await json(
      await h.admin('/api/v1/api-keys', { cookie, json: { name: 'Claude' } }),
    );
    expect(created.key).toMatch(/^mlk_/);
    const list = await json(await h.admin('/api/v1/api-keys', { cookie }));
    expect(JSON.stringify(list)).not.toContain(created.key);

    const bearer = { authorization: `Bearer ${created.key}` };
    expect((await h.admin('/api/v1/links', { headers: bearer })).status).toBe(200);
    // No Origin needed for API keys (not a browser session).
    const link = await h.admin('/api/v1/links', {
      headers: { ...bearer, origin: '' },
      json: { domainId: h.domainId, slug: 'api', type: 'direct', targetUrl: 'https://example.com' },
    });
    expect(link.status).toBe(201);
    expect((await h.admin('/api/v1/users', { headers: bearer })).status).toBe(403);
    expect((await h.admin('/api/v1/api-keys', { headers: bearer })).status).toBe(403);

    await h.admin(`/api/v1/api-keys/${created.id}`, { cookie, method: 'DELETE' });
    expect((await h.admin('/api/v1/links', { headers: bearer })).status).toBe(401);
  });
});

describe('links API', () => {
  it('validates input, rejects duplicate slugs and keeps button ids on update', async () => {
    const h = await setup();
    const cookie = await h.login();
    const bad = await h.admin('/api/v1/links', {
      cookie,
      json: {
        domainId: h.domainId,
        slug: 'a',
        type: 'landing',
        buttons: [{ label: 'x', url: 'javascript:alert(1)' }],
      },
    });
    expect(bad.status).toBe(400);
    expect(
      (
        await h.admin('/api/v1/links', {
          cookie,
          json: { domainId: h.domainId, slug: 'd', type: 'direct' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await h.admin('/api/v1/links', {
          cookie,
          json: { domainId: h.domainId, slug: '_c', type: 'direct', targetUrl: 'https://a.b' },
        })
      ).status,
    ).toBe(400);

    const created = await json(
      await h.admin('/api/v1/links', {
        cookie,
        json: {
          domainId: h.domainId,
          slug: 'a',
          type: 'landing',
          buttons: [
            { label: 'one', url: 'https://one.test' },
            { label: 'two', url: 'https://two.test' },
          ],
        },
      }),
    );
    expect(
      (
        await h.admin('/api/v1/links', {
          cookie,
          json: { domainId: h.domainId, slug: 'a', type: 'direct', targetUrl: 'https://a.b' },
        })
      ).status,
    ).toBe(409);

    const [one, two] = created.buttons;
    const updated = await json(
      await h.admin(`/api/v1/links/${created.id}`, {
        cookie,
        method: 'PUT',
        json: {
          domainId: h.domainId,
          slug: 'a',
          type: 'landing',
          buttons: [
            { ...two, label: 'deux' },
            { label: 'new', url: 'https://new.test' },
          ],
        },
      }),
    );
    expect(updated.buttons[0]).toMatchObject({ id: two.id, label: 'deux', position: 0 });
    expect(updated.buttons.map((b: { id: number }) => b.id)).not.toContain(one.id);

    const toggled = await json(
      await h.admin(`/api/v1/links/${created.id}/enabled`, {
        cookie,
        method: 'PATCH',
        json: { enabled: false },
      }),
    );
    expect(toggled.enabled).toBe(false);
  });

  it('refuses to delete a domain that still has links', async () => {
    const h = await setup();
    const cookie = await h.login();
    await h.admin('/api/v1/links', {
      cookie,
      json: { domainId: h.domainId, slug: 'x', type: 'direct', targetUrl: 'https://a.b' },
    });
    expect(
      (await h.admin(`/api/v1/domains/${h.domainId}`, { cookie, method: 'DELETE' })).status,
    ).toBe(409);
    expect(
      (await h.admin('/api/v1/domains', { cookie, json: { hostname: 'admin.test' } })).status,
    ).toBe(400);
    expect(
      (await h.admin('/api/v1/domains', { cookie, json: { hostname: 'links.test' } })).status,
    ).toBe(409);
  });

  it('accepts image uploads by content and refuses SVG', async () => {
    const h = await setup();
    const cookie = await h.login();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const fd = new FormData();
    fd.set('file', new File([png], 'a.png'));
    const ok = await h.admin('/api/v1/uploads', { cookie, method: 'POST', body: fd });
    expect(ok.status).toBe(201);
    const { url } = await json(ok);
    const served = await h.pub(url);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toContain('image/png');

    const svg = new FormData();
    svg.set(
      'file',
      new File(
        ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
        'x.png',
      ),
    );
    expect((await h.admin('/api/v1/uploads', { cookie, method: 'POST', body: svg })).status).toBe(
      415,
    );
  });
});

describe('branding', () => {
  it('lets admins rename the interface and uses the name for 2FA and MCP', async () => {
    const h = await setup();
    expect(await json(await h.admin('/api/v1/auth/branding'))).toEqual({ name: 'Mes liens' });

    const cookie = await h.login();
    const put = await h.admin('/api/v1/settings/branding', {
      cookie,
      method: 'PUT',
      json: { name: '  Studio Nova  ' },
    });
    expect(put.status).toBe(200);
    expect(await json(await h.admin('/api/v1/auth/branding'))).toEqual({ name: 'Studio Nova' });

    const setupRes = await json(
      await h.admin('/api/v1/auth/totp/setup', { cookie, method: 'POST' }),
    );
    expect(setupRes.uri).toContain('issuer=Studio%20Nova');

    const { key } = await json(await h.admin('/api/v1/api-keys', { cookie, json: { name: 'm' } }));
    const init = await h.admin('/mcp', {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json, text/event-stream' },
      json: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    });
    expect((await json(init)).result.serverInfo.name).toBe('Studio Nova');
  });

  it('refuses empty names and non-admins', async () => {
    const h = await setup();
    const cookie = await h.login();
    expect(
      (await h.admin('/api/v1/settings/branding', { cookie, method: 'PUT', json: { name: ' ' } }))
        .status,
    ).toBe(400);
    await h.createUser('editor@test.dev', 'editor');
    const editor = await h.login('editor@test.dev');
    expect(
      (
        await h.admin('/api/v1/settings/branding', {
          cookie: editor,
          method: 'PUT',
          json: { name: 'X' },
        })
      ).status,
    ).toBe(403);
  });

  it('keeps the interface name out of reach of API keys, demoted admins and colons', async () => {
    const h = await setup();
    await h.createUser('second@test.dev', 'admin');
    const owner = await h.login();
    const second = await h.login('second@test.dev');
    const put = (opts: { cookie?: string; headers?: Record<string, string> }, name: string) =>
      h.admin('/api/v1/settings/branding', { ...opts, method: 'PUT', json: { name } });

    expect((await put({ cookie: owner }, 'Studio:West')).status).toBe(400);

    const { key } = await json(
      await h.admin('/api/v1/api-keys', { cookie: owner, json: { name: 'k' } }),
    );
    expect((await put({ headers: { authorization: `Bearer ${key}` } }, 'Par clé')).status).toBe(
      403,
    );

    const me = await json(await h.admin('/api/v1/auth/me', { cookie: owner }));
    await h.admin(`/api/v1/users/${me.id}`, {
      cookie: second,
      method: 'PATCH',
      json: { role: 'editor' },
    });
    expect((await put({ cookie: owner }, 'Après rétrogradation')).status).toBe(403);
    expect(await json(await h.admin('/api/v1/auth/branding'))).toEqual({ name: 'Mes liens' });
  });
});
