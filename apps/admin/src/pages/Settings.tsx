import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Branding } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, useBranding } from '../lib/hooks';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  LoadError,
  PageHeader,
} from '../components/ui';

export function SettingsPage() {
  const qc = useQueryClient();
  const branding = useBranding();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);

  // Read-only while saving (see the input), so this sync never replaces newer text.
  useEffect(() => {
    if (branding.data) setName(branding.data.name);
  }, [branding.data]);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.put<Branding>('/settings/branding', { name });
      qc.setQueryData(keys.branding, res);
      setMsg({ tone: 'info', text: 'Nom de l’interface mis à jour.' });
    } catch (err) {
      setMsg({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Réglages" description="Paramètres communs à toute l’équipe." />
      {msg && (
        <div className="mb-5">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
      {branding.isError ? (
        <LoadError what="les réglages" onRetry={() => void branding.refetch()} />
      ) : (
        <Card>
          <CardHeader
            title="Nom de l’interface"
            description="Affiché dans l’admin, la page de connexion, les applications de double authentification et Claude (MCP). Il n’apparaît jamais sur vos pages publiques."
          />
          <form
            className="flex flex-col gap-4 px-5 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Nom" htmlFor="s-brand" hint="40 caractères maximum.">
              <Input
                id="s-brand"
                value={name}
                maxLength={40}
                required
                disabled={!branding.data || busy}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button
              type="submit"
              variant="primary"
              className="self-start"
              loading={busy}
              disabled={!branding.data}
            >
              Enregistrer
            </Button>
          </form>
        </Card>
      )}
    </>
  );
}
