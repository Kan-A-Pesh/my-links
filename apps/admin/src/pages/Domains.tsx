import { useState } from 'react';
import { Globe, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Domain } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, useDomains, useMutate, useSystem } from '../lib/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Spinner,
} from '../components/ui';

interface DomainForm {
  id: number | null;
  hostname: string;
  rootRedirect: string;
  notFoundRedirect: string;
}

export function DomainsPage({ canEdit }: { canEdit: boolean }) {
  const domains = useDomains();
  const system = useSystem();
  const [form, setForm] = useState<DomainForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = useMutate(
    (f: DomainForm) => {
      const body = {
        rootRedirect: f.rootRedirect.trim() || null,
        notFoundRedirect: f.notFoundRedirect.trim() || null,
      };
      return f.id
        ? api.patch(`/domains/${f.id}`, body)
        : api.post('/domains', { ...body, hostname: f.hostname.trim() });
    },
    [keys.domains],
  );
  const remove = useMutate((id: number) => api.del(`/domains/${id}`), [keys.domains]);

  const edit = (d?: Domain) =>
    setForm(
      d
        ? {
            id: d.id,
            hostname: d.hostname,
            rootRedirect: d.rootRedirect ?? '',
            notFoundRedirect: d.notFoundRedirect ?? '',
          }
        : { id: null, hostname: '', rootRedirect: '', notFoundRedirect: '' },
    );

  return (
    <>
      <PageHeader
        title="Domaines"
        description="Vos noms de domaine de liens. Le certificat HTTPS est créé automatiquement à la première visite."
        actions={
          canEdit && (
            <Button variant="primary" onClick={() => edit()}>
              <Plus className="size-4" /> Ajouter un domaine
            </Button>
          )
        }
      />
      <div className="mb-6">
        <Alert tone="info">
          Pour chaque domaine : faites pointer un enregistrement DNS A vers l’IP du serveur, puis
          ajoutez le domaine aux « Hostnames » de votre widget Cloudflare Turnstile (10 domaines
          maximum sur l’offre gratuite), sinon les liens protégés ne pourront pas être vérifiés.
          {system.data && (
            <span className="mt-1 block text-muted">Admin servi sur : {system.data.adminHost}</span>
          )}
        </Alert>
      </div>
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {domains.isPending ? (
        <Spinner />
      ) : (domains.data?.length ?? 0) === 0 ? (
        <Card>
          <EmptyState
            icon={<Globe className="size-5" />}
            title="Aucun domaine"
            text="Ajoutez le domaine sur lequel vos liens seront publiés, par exemple liens.mondomaine.com."
            action={
              canEdit && (
                <Button variant="primary" onClick={() => edit()}>
                  Ajouter un domaine
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {domains.data?.map((d) => (
              <li
                key={d.id}
                className="flex items-center gap-4 border-t border-subtle px-5 py-4 first:border-t-0"
              >
                <div className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Globe className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{d.hostname}</p>
                  <p className="truncate text-[13px] text-muted">
                    Racine : {d.rootRedirect ?? 'page « introuvable »'} · Liens inconnus :{' '}
                    {d.notFoundRedirect ?? 'page « introuvable »'}
                  </p>
                </div>
                <Badge>
                  {d.linkCount} lien{d.linkCount > 1 ? 's' : ''}
                </Badge>
                {canEdit && (
                  <>
                    <IconButton label="Modifier" onClick={() => edit(d)}>
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Supprimer"
                      className="hover:text-danger"
                      onClick={() => {
                        if (confirm(`Supprimer ${d.hostname} ?`))
                          remove.mutate(d.id, { onError: (e) => setError(errorMessage(e)) });
                      }}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Modal
        open={form !== null}
        title={form?.id ? `Modifier ${form.hostname}` : 'Ajouter un domaine'}
        onClose={() => setForm(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Annuler
            </Button>
            <Button
              variant="primary"
              loading={save.isPending}
              onClick={() =>
                form &&
                save.mutate(form, {
                  onSuccess: () => {
                    setForm(null);
                    setError(null);
                  },
                  onError: (e) => setError(errorMessage(e)),
                })
              }
            >
              Enregistrer
            </Button>
          </>
        }
      >
        {form && (
          <div className="flex flex-col gap-4">
            {!form.id && (
              <Field
                label="Nom de domaine"
                htmlFor="hostname"
                hint="Sans https:// ni chemin, ex. liens.mondomaine.com"
              >
                <Input
                  id="hostname"
                  autoFocus
                  value={form.hostname}
                  onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                />
              </Field>
            )}
            <Field
              label="Redirection de la racine"
              htmlFor="root"
              hint="Où envoyer les visiteurs de https://domaine/"
            >
              <Input
                id="root"
                placeholder="https://"
                value={form.rootRedirect}
                onChange={(e) => setForm({ ...form, rootRedirect: e.target.value })}
              />
            </Field>
            <Field label="Redirection des liens inconnus" htmlFor="nf">
              <Input
                id="nf"
                placeholder="https://"
                value={form.notFoundRedirect}
                onChange={(e) => setForm({ ...form, notFoundRedirect: e.target.value })}
              />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
          </div>
        )}
      </Modal>
    </>
  );
}
