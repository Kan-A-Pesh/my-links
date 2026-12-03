import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from '@phosphor-icons/react';
import type { Me } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys } from '../lib/hooks';
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader } from '../components/ui';

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="flex flex-col gap-2">
      <Alert>
        Conservez ces codes de secours en lieu sûr. Chacun permet une seule connexion si vous perdez
        votre téléphone.
      </Alert>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-4 font-mono text-sm sm:grid-cols-5">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  );
}

export function ProfilePage({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [name, setName] = useState(me.name);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disablePw, setDisablePw] = useState('');
  const [msg, setMsg] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
    } catch (err) {
      setMsg({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  }
  const refreshMe = () => qc.invalidateQueries({ queryKey: keys.me });

  return (
    <>
      <PageHeader title="Profil" description={me.email} />
      {msg && (
        <div className="mb-5">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Informations" />
          <form
            className="flex flex-col gap-4 px-5 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              void run('name', async () => {
                await api.patch('/auth/profile', { name });
                await refreshMe();
                setMsg({ tone: 'info', text: 'Nom mis à jour.' });
              });
            }}
          >
            <Field label="Nom" htmlFor="p-name">
              <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Button
              type="submit"
              variant="primary"
              className="self-start"
              loading={busy === 'name'}
            >
              Enregistrer le nom
            </Button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Mot de passe" description="Les autres appareils seront déconnectés." />
          <form
            className="flex flex-col gap-4 px-5 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              void run('pw', async () => {
                await api.post('/auth/password', {
                  currentPassword: pw.current,
                  newPassword: pw.next,
                });
                setPw({ current: '', next: '' });
                setMsg({ tone: 'info', text: 'Mot de passe modifié.' });
              });
            }}
          >
            <Field label="Mot de passe actuel" htmlFor="p-cur">
              <Input
                id="p-cur"
                type="password"
                autoComplete="current-password"
                value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })}
              />
            </Field>
            <Field label="Nouveau mot de passe" htmlFor="p-new" hint="10 caractères minimum.">
              <Input
                id="p-new"
                type="password"
                autoComplete="new-password"
                value={pw.next}
                onChange={(e) => setPw({ ...pw, next: e.target.value })}
              />
            </Field>
            <Button type="submit" variant="primary" className="self-start" loading={busy === 'pw'}>
              Changer le mot de passe
            </Button>
          </form>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Double authentification (TOTP)"
            description="Google Authenticator, 1Password, Authy…"
            actions={
              me.totpEnabled ? (
                <Badge tone="success">
                  <ShieldCheck size={12} aria-hidden /> Activée
                </Badge>
              ) : (
                <Badge>Désactivée</Badge>
              )
            }
          />
          <div className="flex flex-col gap-4 px-5 py-5">
            {codes && <BackupCodes codes={codes} />}
            {me.totpEnabled ? (
              <div className="flex flex-col gap-3">
                <Field
                  label="Mot de passe actuel"
                  htmlFor="p-dis"
                  hint="Requis pour régénérer les codes de secours ou désactiver la double authentification."
                >
                  <Input
                    id="p-dis"
                    name="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={disablePw}
                    onChange={(e) => setDisablePw(e.target.value)}
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button
                    loading={busy === 'regen'}
                    disabled={!disablePw}
                    onClick={() =>
                      void run('regen', async () => {
                        const r = await api.post<{ backupCodes: string[] }>(
                          '/auth/totp/backup-codes',
                          { password: disablePw },
                        );
                        setDisablePw('');
                        setCodes(r.backupCodes);
                      })
                    }
                  >
                    Régénérer les codes de secours
                  </Button>
                  <Button
                    variant="danger"
                    loading={busy === 'disable'}
                    disabled={!disablePw}
                    onClick={() =>
                      void run('disable', async () => {
                        await api.post('/auth/totp/disable', { password: disablePw });
                        setDisablePw('');
                        setCodes(null);
                        await refreshMe();
                      })
                    }
                  >
                    Désactiver la double authentification
                  </Button>
                </div>
              </div>
            ) : setup ? (
              <div className="flex flex-col gap-4 sm:flex-row">
                <img
                  src={setup.qr}
                  alt="QR code à scanner avec votre application d’authentification"
                  width={176}
                  height={176}
                  className="size-44 rounded-lg bg-white p-2"
                />
                <div className="flex flex-1 flex-col gap-3">
                  <p className="text-sm text-muted">
                    Scannez le QR code, ou saisissez la clé :{' '}
                    <span className="font-mono text-fg">{setup.secret}</span>
                  </p>
                  <Field label="Code à 6 chiffres" htmlFor="p-code">
                    <Input
                      id="p-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </Field>
                  <Button
                    variant="primary"
                    className="self-start"
                    loading={busy === 'confirm'}
                    onClick={() =>
                      void run('confirm', async () => {
                        const r = await api.post<{ backupCodes: string[] }>('/auth/totp/confirm', {
                          code: code.trim(),
                        });
                        setCodes(r.backupCodes);
                        setSetup(null);
                        setCode('');
                        await refreshMe();
                      })
                    }
                  >
                    Activer la double authentification
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="primary"
                className="self-start"
                loading={busy === 'setup'}
                onClick={() =>
                  void run('setup', async () =>
                    setSetup(await api.post<{ secret: string; qr: string }>('/auth/totp/setup')),
                  )
                }
              >
                Configurer
              </Button>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
