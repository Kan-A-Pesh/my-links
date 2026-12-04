/**
 * Minimal stateless MCP server over Streamable HTTP (JSON responses).
 * Spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
 * Authenticated with an API key (Authorization: Bearer mlk_…).
 */
import { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { groupInputSchema, linkInputSchema } from '@my-links/shared';
import type { AppEnv, Deps } from '../context';
import { groups, links } from '../db/schema';
import { authenticate, requireApiKey } from '../lib/auth';
import { createGroup } from '../services/groups';
import { getLink, listLinks, saveLink } from '../services/links';
import { getBrandName } from '../services/settings';
import { report, summary } from '../services/stats';
import { dayOf } from '../lib/request';

const PROTOCOL_VERSION = '2025-06-18';

const idOnly = z.object({ id: z.number().int().positive() });
const updateLink = z.object({ id: z.number().int().positive(), link: linkInputSchema });
const enabledInput = z.object({ id: z.number().int().positive(), enabled: z.boolean() });
const statsInput = z.object({
  days: z.number().int().min(1).max(365).default(30),
  linkId: z.number().int().positive().optional(),
  groupId: z.number().int().positive().optional(),
  hideBots: z.boolean().default(true),
});

interface Tool {
  description: string;
  input: z.ZodType;
  run: (args: unknown) => unknown;
}

const rpcRequest = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

class ToolError extends Error {}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

export function mcpRoutes(deps: Deps) {
  const { db } = deps;

  const tools: Record<string, Tool> = {
    list_links: {
      description: 'Liste tous les liens (landing pages et liens directs) avec leurs boutons.',
      input: z.object({}),
      run: () => listLinks(db),
    },
    get_link: {
      description: 'Détail d’un lien par identifiant.',
      input: idOnly,
      run: (a) =>
        getLink(db, idOnly.parse(a).id) ??
        (() => {
          throw new ToolError('Lien introuvable');
        })(),
    },
    create_link: {
      description:
        'Crée un lien. type "direct" (targetUrl requis) ou "landing" (landing, buttons, socials). protected=true masque la destination aux robots.',
      input: linkInputSchema,
      run: (a) => saveLink(deps, linkInputSchema.parse(a), null),
    },
    update_link: {
      description: 'Remplace entièrement un lien existant (envoyer l’objet complet).',
      input: updateLink,
      run: (a) => {
        const { id, link } = updateLink.parse(a);
        return saveLink(deps, link, id);
      },
    },
    set_link_enabled: {
      description: 'Active ou désactive un lien.',
      input: enabledInput,
      run: (a) => {
        const { id, enabled } = enabledInput.parse(a);
        const res = db
          .update(links)
          .set({ enabled, updatedAt: deps.now() })
          .where(eq(links.id, id))
          .run();
        if (res.changes === 0) throw new ToolError('Lien introuvable');
        return getLink(db, id);
      },
    },
    delete_link: {
      description: 'Supprime définitivement un lien et ses statistiques.',
      input: idOnly,
      run: (a) => {
        const res = db
          .delete(links)
          .where(eq(links.id, idOnly.parse(a).id))
          .run();
        if (res.changes === 0) throw new ToolError('Lien introuvable');
        return { ok: true };
      },
    },
    list_groups: {
      description: 'Liste les groupes de liens.',
      input: z.object({}),
      run: () => db.select().from(groups).orderBy(asc(groups.position)).all(),
    },
    create_group: {
      description: 'Crée un groupe de liens, placé après les groupes existants.',
      input: groupInputSchema,
      run: (a) => createGroup(db, groupInputSchema.parse(a).name),
    },
    list_domains: {
      description: 'Liste les domaines déclarés (domainId nécessaire pour créer un lien).',
      input: z.object({}),
      run: () => db.query.domains.findMany(),
    },
    get_stats: {
      description:
        'Statistiques (visites, clics, tentatives bloquées, pays, referers, appareils) sur N jours.',
      input: statsInput,
      run: (a) => {
        const q = statsInput.parse(a);
        const now = deps.now();
        return {
          summary: summary(db, now, q.hideBots),
          report: report(db, {
            from: dayOf(now - (q.days - 1) * 86_400_000),
            to: dayOf(now),
            linkId: q.linkId,
            groupId: q.groupId,
            hideBots: q.hideBots,
          }),
        };
      },
    },
  };

  async function handle(msg: z.infer<typeof rpcRequest>): Promise<unknown> {
    switch (msg.method) {
      case 'initialize':
        return {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: getBrandName(db), version: deps.config.version },
          instructions:
            'Gestion des liens : liens directs, landing pages, groupes, domaines et statistiques.',
        };
      case 'ping':
        return {};
      case 'tools/list':
        return {
          tools: Object.entries(tools).map(([name, t]) => ({
            name,
            description: t.description,
            inputSchema: z.toJSONSchema(t.input, { io: 'input', unrepresentable: 'any' }),
          })),
        };
      case 'tools/call': {
        const name = typeof msg.params?.name === 'string' ? msg.params.name : '';
        const tool = tools[name];
        if (!tool) throw new RpcError(-32602, `Outil inconnu : ${name}`);
        try {
          const result = await tool.run(msg.params?.arguments ?? {});
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        } catch (err) {
          const text =
            err instanceof z.ZodError
              ? `Arguments invalides : ${err.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`
              : err instanceof Error
                ? err.message
                : 'Erreur';
          return { content: [{ type: 'text', text }], isError: true };
        }
      }
      default:
        throw new RpcError(-32601, `Méthode inconnue : ${msg.method}`);
    }
  }

  const app = new Hono<AppEnv>();
  app.use('*', authenticate(deps), requireApiKey);
  app.get('/', (c) => c.body(null, 405, { Allow: 'POST' }));
  app.delete('/', (c) => c.body(null, 405, { Allow: 'POST' }));
  app.post('/', async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const batch = Array.isArray(body) ? body : [body];
    const responses: unknown[] = [];
    for (const item of batch) {
      const parsed = rpcRequest.safeParse(item);
      if (!parsed.success) {
        responses.push({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'Requête invalide' },
        });
        continue;
      }
      const msg = parsed.data;
      if (msg.id === undefined) continue; // notification: no response
      try {
        responses.push({ jsonrpc: '2.0', id: msg.id, result: await handle(msg) });
      } catch (err) {
        const code = err instanceof RpcError ? err.code : -32603;
        const message = err instanceof Error ? err.message : 'Erreur interne';
        responses.push({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
      }
    }
    if (responses.length === 0) return c.body(null, 202);
    return c.json(Array.isArray(body) ? responses : responses[0]);
  });
  return app;
}
