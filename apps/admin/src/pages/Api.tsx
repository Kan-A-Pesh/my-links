import { useState } from 'react';
import { Key, Plus, Trash } from '@phosphor-icons/react';
import { api, errorMessage } from '../lib/api';
import { keys, useApiKeys, useBrandName, useMutate } from '../lib/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  ListSkeleton,
  useConfirm,
  CopyButton,
  LoadError,
} from '../components/ui';

const dt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

function CopyBlock({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface-2 py-1 pr-1 pl-3">
      <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[12px] leading-relaxed whitespace-pre">
        {text}
      </pre>
      <CopyButton text={text} />
    </div>
  );
}

/** Connector name for `claude mcp add`: the interface name as a slug. */
function slugify(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'liens';
}

export function ApiPage() {
  const list = useApiKeys();
  const brandName = useBrandName();
  const mcpName = slugify(brandName);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const create = useMutate(
    (n: string) => api.post<{ key: string }>('/api-keys', { name: n }),
    [keys.apiKeys],
  );
  const revoke = useMutate((id: number) => api.del(`/api-keys/${id}`), [keys.apiKeys]);
  const origin = window.location.origin;

  return (
    <>
      <PageHeader
        title="API & MCP"
        description="Pilotez vos liens par l’API REST ou depuis Claude avec le serveur MCP."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Nouvelle clé
          </Button>
        }
      />
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="flex flex-col gap-6">
        <Card className="overflow-hidden">
          <CardHeader
            title="Clés API"
            description="Une clé donne un accès administrateur aux liens, groupes, domaines et statistiques (pas à l’équipe ni aux clés)."
          />
          {list.isError ? (
            <LoadError what="les clés API" onRetry={() => void list.refetch()} />
          ) : list.isPending ? (
            <ListSkeleton />
          ) : (list.data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Key size={20} aria-hidden />}
              title="Aucune clé"
              text="Créez une clé pour connecter un script, une automatisation ou Claude."
            />
          ) : (
            <ul>
              {list.data?.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center gap-4 border-t border-subtle px-5 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{k.name}</p>
                    <p className="text-[13px] text-muted">
                      <span className="font-mono">{k.prefix}…</span> · créée le{' '}
                      {dt.format(k.createdAt)}
                      {k.lastUsedAt && ` · utilisée le ${dt.format(k.lastUsedAt)}`}
                    </p>
                  </div>
                  {k.revokedAt ? (
                    <Badge tone="danger">Révoquée</Badge>
                  ) : (
                    <IconButton
                      label="Révoquer"
                      className="hover:text-danger"
                      onClick={async () => {
                        const ok = await confirm.ask({
                          title: 'Révoquer cette clé ?',
                          message: `Les intégrations qui utilisent « ${k.name} » cesseront de fonctionner immédiatement.`,
                          confirmLabel: 'Révoquer la clé',
                        });
                        if (ok) revoke.mutate(k.id, { onError: (e) => setError(errorMessage(e)) });
                      }}
                    >
                      <Trash aria-hidden />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="API REST" />
          <div className="flex flex-col gap-3 px-5 py-5 text-sm">
            <p className="text-muted">Authentifiez chaque requête avec l’en-tête Authorization.</p>
            <CopyBlock text={`curl -H "Authorization: Bearer mlk_…" ${origin}/api/v1/links`} />
            <ul className="grid gap-1 font-mono text-[12px] text-muted sm:grid-cols-2">
              <li>GET /api/v1/links · POST /api/v1/links</li>
              <li>GET|PUT|DELETE /api/v1/links/:id</li>
              <li>PATCH /api/v1/links/:id/enabled</li>
              <li>GET|POST /api/v1/groups · PATCH|DELETE /:id</li>
              <li>GET|POST /api/v1/domains · PATCH|DELETE /:id</li>
              <li>GET /api/v1/stats?from=&to=&linkId=&groupId=</li>
              <li>GET /api/v1/stats/summary</li>
              <li>POST /api/v1/uploads (multipart « file »)</li>
            </ul>
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Serveur MCP"
            description={`Ajoutez ${brandName || 'cette instance'} comme connecteur dans Claude (HTTP streamable).`}
          />
          <div className="flex flex-col gap-3 px-5 py-5 text-sm">
            <Field label="URL du serveur">
              <CopyBlock text={`${origin}/mcp`} />
            </Field>
            <p className="text-muted">Claude Code :</p>
            <CopyBlock
              text={`claude mcp add --transport http ${mcpName} ${origin}/mcp --header "Authorization: Bearer mlk_…"`}
            />
            <p className="text-muted">
              Outils : list_links, get_link, create_link, update_link, set_link_enabled,
              delete_link, list_groups, create_group, list_domains, get_stats.
            </p>
          </div>
        </Card>
      </div>
      <Modal
        open={creating}
        title={created ? 'Clé créée' : 'Nouvelle clé API'}
        onClose={() => {
          setCreating(false);
          setCreated(null);
          setName('');
        }}
        footer={
          created ? (
            <Button
              variant="primary"
              onClick={() => {
                setCreating(false);
                setCreated(null);
                setName('');
              }}
            >
              J’ai copié la clé
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={create.isPending}
              disabled={!name.trim()}
              onClick={() =>
                create.mutate(name, {
                  onSuccess: (r) => setCreated(r.key),
                  onError: (e) => setError(errorMessage(e)),
                })
              }
            >
              Créer la clé
            </Button>
          )
        }
      >
        {created ? (
          <div className="flex flex-col gap-3">
            <Alert>Copiez cette clé maintenant : elle ne sera plus jamais affichée.</Alert>
            <CopyBlock text={created} />
          </div>
        ) : (
          <Field
            label="Nom de la clé"
            htmlFor="key-name"
            hint="Pour vous en souvenir, ex. « Claude » ou « Zapier »."
          >
            <Input id="key-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
      </Modal>
      {confirm.dialog}
    </>
  );
}
