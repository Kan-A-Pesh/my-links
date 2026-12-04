import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { keys, useBrandName, useMe } from './lib/hooks';
import { LoginPage } from './pages/Login';

const DashboardPage = lazy(() =>
  import('./pages/Dashboard').then((m) => ({ default: m.DashboardPage })),
);
const LinksPage = lazy(() => import('./pages/Links').then((m) => ({ default: m.LinksPage })));
const LinkEditorPage = lazy(() =>
  import('./pages/LinkEditor').then((m) => ({ default: m.LinkEditorPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/Analytics').then((m) => ({ default: m.AnalyticsPage })),
);
const DomainsPage = lazy(() => import('./pages/Domains').then((m) => ({ default: m.DomainsPage })));
const TeamPage = lazy(() => import('./pages/Team').then((m) => ({ default: m.TeamPage })));
const ApiPage = lazy(() => import('./pages/Api').then((m) => ({ default: m.ApiPage })));
const SettingsPage = lazy(() =>
  import('./pages/Settings').then((m) => ({ default: m.SettingsPage })),
);
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));

export function App() {
  const me = useMe();
  const qc = useQueryClient();
  const brandName = useBrandName();

  useEffect(() => {
    if (brandName) document.title = brandName;
  }, [brandName]);

  useEffect(() => {
    const onUnauthorized = () => qc.setQueryData(keys.me, null);
    window.addEventListener('ml:unauthorized', onUnauthorized);
    return () => window.removeEventListener('ml:unauthorized', onUnauthorized);
  }, [qc]);

  if (me.isPending) return <Spinner />;
  if (!me.data) return <LoginPage />;
  const isAdmin = me.data.role === 'admin';

  return (
    <BrowserRouter>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route element={<Layout me={me.data} />}>
            <Route index element={<DashboardPage />} />
            <Route path="links" element={<LinksPage />} />
            <Route path="links/new" element={<LinkEditorPage />} />
            <Route path="links/:id" element={<LinkEditorPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="domains" element={<DomainsPage canEdit={isAdmin} />} />
            {isAdmin && <Route path="team" element={<TeamPage me={me.data} />} />}
            {isAdmin && <Route path="api" element={<ApiPage />} />}
            {isAdmin && <Route path="settings" element={<SettingsPage />} />}
            <Route path="profile" element={<ProfilePage me={me.data} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
