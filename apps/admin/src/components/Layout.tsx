import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChartBar,
  Desktop,
  GearSix,
  Globe,
  Key,
  LinkSimple,
  List,
  Moon,
  SignOut,
  SquaresFour,
  Sun,
  User,
  Users,
  X,
  type Icon,
} from '@phosphor-icons/react';
import type { Me } from '@my-links/shared';
import { ApiError, api } from '../lib/api';
import { keys, useBrandName } from '../lib/hooks';
import { useTheme, type Theme } from '../lib/theme';
import { Logo } from './Logo';
import { IconButton, SegmentedControl, cn } from './ui';

const NAV: { to: string; label: string; icon: Icon; end?: boolean; admin?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: SquaresFour, end: true },
  { to: '/links', label: 'Liens', icon: LinkSimple },
  { to: '/analytics', label: 'Statistiques', icon: ChartBar },
  { to: '/domains', label: 'Domaines', icon: Globe },
  { to: '/team', label: 'Équipe', icon: Users, admin: true },
  { to: '/api', label: 'API & MCP', icon: Key, admin: true },
  { to: '/settings', label: 'Réglages', icon: GearSix, admin: true },
  { to: '/profile', label: 'Profil', icon: User },
];

const THEMES: { value: Theme; label: string; icon: Icon }[] = [
  { value: 'light', label: 'Thème clair', icon: Sun },
  { value: 'dark', label: 'Thème sombre', icon: Moon },
  { value: 'system', label: 'Thème du système', icon: Desktop },
];

export function Layout({ me }: { me: Me }) {
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = menuRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const qc = useQueryClient();
  const brandName = useBrandName();

  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function logout() {
    setLogoutError(null);
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // 401 means the session is already gone: that is a successful logout.
      if (!(err instanceof ApiError && err.status === 401)) {
        setLogoutError('Déconnexion impossible, vérifiez votre connexion et réessayez.');
        return;
      }
    }
    qc.clear();
    qc.setQueryData(keys.me, null);
  }

  const sidebar = (
    <nav
      aria-label="Navigation principale"
      className="flex h-full flex-col gap-0.5 px-3 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]"
      style={{ background: 'var(--sidebar)', color: 'var(--sidebar-text)' }}
    >
      <div className="mb-7 flex items-center gap-2.5 px-2.5">
        <Logo className="size-7" />
        <span translate="no" className="truncate text-[15px] font-semibold text-white">
          {brandName}
        </span>
      </div>
      {NAV.filter((n) => !n.admin || me.role === 'admin').map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cn(
              'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-[background-color,color] duration-150',
              isActive
                ? 'bg-[var(--sidebar-active)] text-white before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-[var(--accent)]'
                : 'hover:bg-[var(--sidebar-active)] hover:text-white',
            )
          }
        >
          <n.icon aria-hidden />
          {n.label}
        </NavLink>
      ))}
      <div className="mt-auto flex flex-col gap-2">
        <SegmentedControl
          legend="Thème"
          iconOnly
          value={theme}
          onChange={setTheme}
          className="border-0 bg-transparent"
          segmentClassName="h-9 flex-1 text-[var(--sidebar-text)] hover:text-white"
          options={THEMES.map((t) => ({
            value: t.value,
            label: t.label,
            icon: <t.icon aria-hidden />,
            activeClass: 'bg-[var(--sidebar-active)] text-white',
          }))}
        />
        {logoutError && (
          <p role="alert" className="px-2 text-[12px] text-pretty text-[oklch(0.82_0.09_27)]">
            {logoutError}
          </p>
        )}
        <div className="flex items-center gap-3 border-t border-white/8 px-2 pt-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--sidebar-active)] text-[13px] font-semibold text-white">
            {me.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-white">{me.name}</p>
            <p className="text-[12px]">{me.role === 'admin' ? 'Administrateur' : 'Éditeur'}</p>
          </div>
          <IconButton
            label="Se déconnecter"
            onClick={logout}
            className="text-[var(--sidebar-text)] hover:bg-[var(--sidebar-active)] hover:text-white"
          >
            <SignOut aria-hidden />
          </IconButton>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Aller au contenu
      </a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 lg:block">{sidebar}</aside>
      {/* Native modal dialog: background inert, focus trapped, Escape closes, and focus
          returns to the menu button. */}
      <dialog
        ref={menuRef}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        className="m-0 h-dvh max-h-none w-64 max-w-none overscroll-contain border-0 p-0 backdrop:bg-black/40 lg:hidden"
      >
        {open && sidebar}
      </dialog>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-subtle bg-app px-2 py-2 lg:hidden">
          <button
            type="button"
            aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="grid size-10 place-items-center rounded-lg hover:bg-surface-2"
          >
            {open ? <X size={20} aria-hidden /> : <List size={20} aria-hidden />}
          </button>
          <Logo className="size-6" />
          <span translate="no" className="truncate font-semibold">
            {brandName}
          </span>
        </header>
        <main id="main" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
          <Outlet />
          <footer className="mt-16 border-t border-subtle pt-4 text-[12px] text-muted">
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
