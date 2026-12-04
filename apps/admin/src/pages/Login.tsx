import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@my-links/shared';
import { ApiError, api, errorMessage } from '../lib/api';
import { keys, useBrandName } from '../lib/hooks';
import { Logo } from '../components/Logo';
import { Button, Field, Input } from '../components/ui';

type LoginResponse = { totpRequired: true; ticket: string } | { totpRequired: false; user: Me };

export function LoginPage() {
  const qc = useQueryClient();
  const brandName = useBrandName();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function backToPassword() {
    setTicket(null);
    setCode('');
    setError(null);
  }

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
      // An expired two-factor ticket means starting over from the password step.
      if (ticket && err instanceof ApiError && err.status === 401 && /expirée/.test(err.message)) {
        setTicket(null);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-app px-4 py-10">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-6" noValidate={false}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5">
            <Logo className="size-9" />
            <span translate="no" className="truncate text-[15px] font-semibold">
              {brandName}
            </span>
          </div>
          <div>
            <h1 className="font-serif text-[34px] leading-[1.1] text-balance">
              {ticket ? 'Double authentification' : 'Connexion'}
            </h1>
            <p className="mt-2 text-sm text-pretty text-muted">
              {ticket
                ? 'Saisissez le code de votre application d’authentification ou un code de secours.'
                : 'Accédez à vos liens et à leurs statistiques.'}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          {ticket ? (
            <Field
              label="Code"
              htmlFor="code"
              error={error}
              hint="Code à 6 chiffres ou code de secours."
            >
              <Input
                id="code"
                name="code"
                autoCapitalize="none"
                autoComplete="one-time-code"
                spellCheck={false}
                placeholder="123456 ou a1b2c-3d4e5…"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          ) : (
            <>
              <Field label="E-mail" htmlFor="email">
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field label="Mot de passe" htmlFor="password" error={error}>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            </>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Button type="submit" variant="primary" loading={busy} className="w-full">
            {ticket ? 'Vérifier le code' : 'Se connecter'}
          </Button>
          {ticket && (
            <Button variant="ghost" className="w-full" onClick={backToPassword}>
              Revenir au mot de passe
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
