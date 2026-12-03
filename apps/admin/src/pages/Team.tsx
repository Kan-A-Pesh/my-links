import { useState } from 'react';
import { PencilSimple, Plus, ShieldCheck, Trash } from '@phosphor-icons/react';
import type { Me, Role, User } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, useMutate, useUsers } from '../lib/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
  ListSkeleton,
  useConfirm,
  LoadError,
} from '../components/ui';

interface UserForm {
  id: number | null;
  email: string;
  name: string;
  role: Role;
  password: string;
}

export function TeamPage({ me }: { me: Me }) {
  const users = useUsers();
  const [form, setForm] = useState<UserForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const save = useMutate(
    (f: UserForm) => {
      if (f.id)
        return api.patch(`/users/${f.id}`, {
          name: f.name,
          role: f.role,
          ...(f.password ? { password: f.password } : {}),
        });
      return api.post('/users', {
        email: f.email,
        name: f.name,
        role: f.role,
        password: f.password,
      });
    },
    [keys.users],
  );
  const remove = useMutate((id: number) => api.del(`/users/${id}`), [keys.users]);

  const open = (u?: User) =>
    setForm(
      u
        ? { id: u.id, email: u.email, name: u.name, role: u.role, password: '' }
        : { id: null, email: '', name: '', role: 'editor', password: '' },
    );

  return (
    <>
      <PageHeader
        title="Équipe"
        description="Administrateurs : accès complet. Éditeurs : liens, groupes, pages et statistiques."
        actions={
          <Button variant="primary" onClick={() => open()}>
            <Plus aria-hidden /> Inviter un membre
          </Button>
        }
      />
      {error && !form && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {users.isError ? (
        <LoadError what="l’équipe" onRetry={() => void users.refetch()} />
      ) : users.isPending ? (
        <ListSkeleton />
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {users.data?.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-4 border-t border-subtle px-5 py-4 first:border-t-0"
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-muted">
                  {u.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {u.name}{' '}
                    {u.id === me.id && (
                      <span className="text-[13px] font-normal text-muted">(vous)</span>
                    )}
                  </p>
                  <p className="truncate text-[13px] text-muted">{u.email}</p>
                </div>
                {u.totpEnabled && (
                  <Badge tone="success">
                    <ShieldCheck aria-hidden /> 2FA
                  </Badge>
                )}
                <Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>
                  {u.role === 'admin' ? 'Administrateur' : 'Éditeur'}
                </Badge>
                <IconButton label="Modifier" onClick={() => open(u)}>
                  <PencilSimple aria-hidden />
                </IconButton>
                <IconButton
                  label="Supprimer"
                  className="hover:text-danger"
                  disabled={u.id === me.id}
                  onClick={async () => {
                    const ok = await confirm.ask({
                      title: 'Retirer ce membre ?',
                      message: `${u.name} n’aura plus accès à l’admin.`,
                      confirmLabel: 'Retirer le membre',
                    });
                    if (ok) remove.mutate(u.id, { onError: (e) => setError(errorMessage(e)) });
                  }}
                >
                  <Trash aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Modal
        open={form !== null}
        title={form?.id ? 'Modifier le membre' : 'Nouveau membre'}
        onClose={() => {
          setForm(null);
          setError(null);
        }}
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
              <Field label="E-mail" htmlFor="u-email">
                <Input
                  id="u-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
            )}
            <Field label="Nom" htmlFor="u-name">
              <Input
                id="u-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Rôle" htmlFor="u-role">
              <Select
                id="u-role"
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value === 'admin' ? 'admin' : 'editor' })
                }
              >
                <option value="editor">Éditeur</option>
                <option value="admin">Administrateur</option>
              </Select>
            </Field>
            <Field
              label={form.id ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe initial'}
              htmlFor="u-pw"
              hint="10 caractères minimum. Transmettez-le au membre, qui pourra le changer dans son profil."
            >
              <Input
                id="u-pw"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
          </div>
        )}
      </Modal>
      {confirm.dialog}
    </>
  );
}
