import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
  UserRound,
  Users,
} from 'lucide-react';
import type { Me } from '@my-links/shared';
import { api } from '../lib/api';
import { keys } from '../lib/hooks';
import { useTheme, type Theme } from '../lib/theme';
import { Logo } from './Logo';
import { cx } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, admin: false },
  { to: '/links', label: 'Liens', icon: Link2, end: false, admin: false },
  { to: '/analytics', label: 'Statistiques', icon: BarChart3, end: false, admin: false },
  { to: '/domains', label: 'Domaines', icon: Globe, end: false, admin: false },
  { to: '/team', label: 'Équipe', icon: Users, end: false, admin: true },
  { to: '/api', label: 'API & MCP', icon: KeyRound, end: false, admin: true },
  { to: '/profile', label: 'Profil', icon: UserRound, end: false, admin: false },
];

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
];

export function Layout({ me }: { me: Me }) {
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();

  async function logout() {
    await api.post('/auth/logout').catch(() => undefined);
    qc.clear();
    qc.setQueryData(keys.me, null);
  }

  const sidebar = (
    <nav
      aria-label="Navigation principale"
      className="flex h-full flex-col gap-1 px-3 py-5"
      style={{ background: 'var(--sidebar)', color: 'var(--sidebar-text)' }}
    >
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <Logo />
        <span className="text-[17px] font-semibold tracking-tight text-white">my-links</span>
      </div>
      {NAV.filter((n) => !n.admin || me.role === 'admin').map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150',
              isActive
                ? 'bg-accent text-white shadow-[0_6px_18px_-6px_var(--color-accent)]'
                : 'hover:bg-white/8 hover:text-white',
            )
          }
        >
          <n.icon className="size-[18px]" aria-hidden />
          {n.label}
        </NavLink>
      ))}
      <div className="mt-auto flex flex-col gap-3 px-1">
        <div className="flex rounded-xl bg-white/6 p-1" role="radiogroup" aria-label="Thème">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={theme === t.value}
              title={t.label}
              aria-label={t.label}
              onClick={() => setTheme(t.value)}
              className={cx(
                'flex flex-1 items-center justify-center rounded-lg py-1.5 transition-colors duration-150',
                theme === t.value ? 'bg-white/14 text-white' : 'hover:text-white',
              )}
            >
              <t.icon className="size-4" />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="grid size-8 place-items-center rounded-full bg-accent/30 text-[13px] font-semibold text-white">
            {me.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-white">{me.name}</p>
            <p className="text-[12px] opacity-70">
              {me.role === 'admin' ? 'Administrateur' : 'Éditeur'}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            aria-label="Se déconnecter"
            title="Se déconnecter"
            className="grid size-8 place-items-center rounded-lg transition-colors duration-150 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Fermer le menu"
            className="absolute inset-0 bg-black/50"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-subtle bg-surface/80 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            aria-label="Ouvrir le menu"
            onClick={() => setOpen(true)}
            className="grid size-9 place-items-center rounded-lg hover:bg-surface-2"
          >
            <Menu className="size-5" />
          </button>
          <Logo className="size-7" />
          <span className="font-semibold">my-links</span>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
          <footer className="mt-12 text-center text-[12px] text-muted">
            Géolocalisation IP :{' '}
            <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline">
              DB-IP
            </a>{' '}
            (CC BY 4.0)
          </footer>
        </main>
      </div>
    </div>
  );
}
