import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys } from '../lib/hooks';
import { Logo } from '../components/Logo';
import { Button, Field, Input } from '../components/ui';

type LoginResponse = { totpRequired: true; ticket: string } | { totpRequired: false; user: Me };

export function LoginPage() {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (ticket) {
        const res = await api.post<{ user: Me }>('/auth/login/totp', { ticket, code });
        qc.setQueryData(keys.me, res.user);
      } else {
        const res = await api.post<LoginResponse>('/auth/login', { email, password });
        if (res.totpRequired) setTicket(res.ticket);
        else qc.setQueryData(keys.me, res.user);
      }
    } catch (err) {
      setError(errorMessage(err));
      if (ticket && err instanceof Error && /expirée/.test(err.message)) setTicket(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full place-items-center bg-[radial-gradient(ellipse_at_top,oklch(0.3_0.12_285),oklch(0.14_0.04_272)_60%)] px-4 py-10">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-5 rounded-3xl border border-subtle bg-surface p-7 shadow-2xl"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-11" />
          <div>
            <h1 className="text-xl font-semibold">
              {ticket ? 'Double authentification' : 'Connexion à my-links'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {ticket
                ? 'Saisissez le code de votre application ou un code de secours.'
                : 'Accédez à vos liens et statistiques.'}
            </p>
          </div>
        </div>
        {ticket ? (
          <Field label="Code à 6 chiffres" htmlFor="code">
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!error}
            />
          </Field>
        ) : (
          <>
            <Field label="E-mail" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Mot de passe" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!error}
              />
            </Field>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy} className="w-full">
          {ticket ? 'Vérifier le code' : 'Se connecter'}
        </Button>
        {ticket && (
          <button
            type="button"
            className="text-sm text-muted hover:text-fg"
            onClick={() => {
              setTicket(null);
              setCode('');
              setError(null);
            }}
          >
            Revenir à la connexion
          </button>
        )}
      </form>
    </div>
  );
}
