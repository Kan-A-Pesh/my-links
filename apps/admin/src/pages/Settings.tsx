import { useState } from 'react';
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
  // Draft typed by the user; null means "show the saved name". A background refresh only
  // replaces what is displayed while nothing has been typed.
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? branding.data?.name ?? '';
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.put<Branding>('/settings/branding', { name });
      // A read started before the save must not land after it and restore the old name.
      await qc.cancelQueries({ queryKey: keys.branding });
      qc.setQueryData(keys.branding, res);
      setDraft(null);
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
      {/* A failed refresh keeps the cached name, the draft and Save usable below the retry. */}
      {branding.isError && (
        <div className="mb-5">
          <LoadError what="les réglages" onRetry={() => void branding.refetch()} />
        </div>
      )}
      {(branding.data || !branding.isError) && (
        <Card>
          <CardHeader
            title="Nom de l’interface"
            description="Affiché dans l’admin, la page de connexion et Claude (MCP), et utilisé pour les nouvelles inscriptions à la double authentification (les entrées déjà ajoutées gardent leur ancien nom). Il n’apparaît jamais sur vos pages publiques."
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
                onChange={(e) => setDraft(e.target.value)}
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
