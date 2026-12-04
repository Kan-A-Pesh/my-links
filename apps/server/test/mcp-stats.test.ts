import { describe, expect, it } from 'vitest';
import { json, setup, BOT_UA } from './helpers';

async function rpc(
  h: Awaited<ReturnType<typeof setup>>,
  key: string,
  method: string,
  params?: unknown,
) {
  const res = await h.admin('/mcp', {
    headers: { authorization: `Bearer ${key}`, accept: 'application/json, text/event-stream' },
    json: { jsonrpc: '2.0', id: 1, method, params },
  });
  return { status: res.status, body: await json(res) };
}

describe('MCP', () => {
  it('requires an API key', async () => {
    const h = await setup();
    const res = await h.admin('/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'initialize' } });
    expect(res.status).toBe(401);
  });

  it('refuses browser sessions: MCP needs an API key', async () => {
    const h = await setup();
    const cookie = await h.login();
    const res = await h.admin('/mcp', { cookie, json: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    expect(res.status).toBe(403);
  });

  it('appends groups created over MCP after the existing ones', async () => {
    const h = await setup();
    const cookie = await h.login();
    await h.admin('/api/v1/groups', { cookie, json: { name: 'REST' } });
    const { key } = await json(
      await h.admin('/api/v1/api-keys', { cookie, json: { name: 'mcp' } }),
    );
    await rpc(h, key, 'tools/call', { name: 'create_group', arguments: { name: 'MCP' } });
    const list = await json(await h.admin('/api/v1/groups', { cookie }));
    expect(list.map((g: { name: string }) => g.name)).toEqual(['REST', 'MCP']);
    expect(list[1].position).toBeGreaterThan(list[0].position);
  });

  it('initializes, lists tools and creates a link', async () => {
    const h = await setup();
    const cookie = await h.login();
    const { key } = await json(
      await h.admin('/api/v1/api-keys', { cookie, json: { name: 'mcp' } }),
    );
    const init = await rpc(h, key, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 't', version: '1' },
    });
    expect(init.body.result.serverInfo.name).toBe('Mes liens');
    const tools = await rpc(h, key, 'tools/list');
    const names = tools.body.result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['list_links', 'create_link', 'get_stats', 'list_domains']),
    );
    const create = tools.body.result.tools.find((t: { name: string }) => t.name === 'create_link');
    expect(create.inputSchema.type).toBe('object');

    const call = await rpc(h, key, 'tools/call', {
      name: 'create_link',
      arguments: {
        domainId: h.domainId,
        slug: 'mcp',
        type: 'direct',
        targetUrl: 'https://example.com',
      },
    });
    expect(call.body.result.isError).toBeFalsy();
    expect(JSON.parse(call.body.result.content[0].text)).toMatchObject({
      slug: 'mcp',
      protected: true,
    });

    const invalid = await rpc(h, key, 'tools/call', {
      name: 'create_link',
      arguments: { slug: 'x' },
    });
    expect(invalid.body.result.isError).toBe(true);
    const unknown = await rpc(h, key, 'nope');
    expect(unknown.body.error.code).toBe(-32601);
  });
});

describe('stats', () => {
  it('aggregates visits, clicks and blocked attempts with the bot toggle', async () => {
    const h = await setup();
    const cookie = await h.login();
    const link = await json(
      await h.admin('/api/v1/links', {
        cookie,
        json: {
          domainId: h.domainId,
          slug: 's',
          type: 'landing',
          buttons: [{ label: 'b', url: 'https://b.test', protected: false }],
        },
      }),
    );
    await h.pub('/s', { headers: { referer: 'https://www.instagram.com/' } });
    await h.pub('/s', { ua: BOT_UA });
    await h.pub(`/_b/${link.buttons[0].id}`);
    h.geo.country = 'BE';
    h.clock.now += 86_400_000;
    await h.pub('/s');

    const q = (hide: string) =>
      h.admin(`/api/v1/stats?from=2026-06-14&to=2026-06-17&linkId=${link.id}&hideBots=${hide}`, {
        cookie,
      });
    const humans = await json(await q('1'));
    expect(humans.totals).toEqual({ visits: 2, clicks: 1, blocked: 0 });
    expect(humans.series).toHaveLength(4);
    expect(humans.series.find((p: { day: string }) => p.day === '2026-06-15')).toMatchObject({
      visits: 1,
      clicks: 1,
    });
    expect(humans.countries).toEqual(
      expect.arrayContaining([
        { key: 'FR', count: 1 },
        { key: 'BE', count: 1 },
      ]),
    );
    expect(humans.referers).toEqual([{ key: 'instagram.com', count: 1 }]);
    const all = await json(await q('0'));
    expect(all.totals.visits).toBe(3);

    const summary = await json(await h.admin('/api/v1/stats/summary', { cookie }));
    expect(summary).toMatchObject({ activeLinks: 1, visitsMonth: 2, visitsTotal: 2 });
  });
});
