import { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { rangeFromDays, useLinks, useStats, useSummary, useSystem } from '../lib/hooks';
import { BotToggle, Breakdown, Kpi, PeriodTabs, VisitsChart } from '../components/StatsView';
import { Alert, Card, CardHeader, PageHeader, Select, Spinner } from '../components/ui';

export function DashboardPage() {
  const [hideBots, setHideBots] = useState(true);
  const [days, setDays] = useState(30);
  const [linkId, setLinkId] = useState<number | undefined>();
  const summary = useSummary(hideBots);
  const links = useLinks();
  const system = useSystem();
  const stats = useStats({ ...rangeFromDays(days), linkId, hideBots });

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Vue d’ensemble de vos liens"
        actions={
          <>
            <BotToggle value={hideBots} onChange={setHideBots} />
            <Link
              to="/links/new"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
            >
              <Plus className="size-4" /> Nouveau lien
            </Link>
          </>
        }
      />
      {system.data && !system.data.turnstileConfigured && (
        <div className="mb-6">
          <Alert tone="danger">
            Cloudflare Turnstile n’est pas configuré : les liens protégés restent verrouillés pour
            tout le monde. Renseignez TURNSTILE_SITE_KEY et TURNSTILE_SECRET_KEY.
          </Alert>
        </div>
      )}
      {system.data?.turnstileTestMode && (
        <div className="mb-6">
          <Alert>
            Turnstile utilise les clés de test Cloudflare : la protection anti-bot est inactive
            (développement).
          </Alert>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Liens actifs" value={summary.data?.activeLinks} />
        <Kpi label="Visites ce mois-ci" value={summary.data?.visitsMonth} />
        <Kpi label="Visites totales" value={summary.data?.visitsTotal} />
        <Kpi label="Tentatives bloquées (mois)" value={summary.data?.blockedMonth} />
      </div>
      <Card className="mt-6">
        <CardHeader
          title="Visites"
          description={linkId ? 'Lien sélectionné' : 'Tous les liens'}
          actions={
            <>
              <Select
                aria-label="Lien"
                className="h-9 w-56"
                value={linkId ?? ''}
                onChange={(e) => setLinkId(e.target.value ? Number(e.target.value) : undefined)}
              >
                <option value="">Tous les liens</option>
                {links.data?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title || `${l.hostname}/${l.slug}`}
                  </option>
                ))}
              </Select>
              <PeriodTabs value={days} onChange={setDays} />
            </>
          }
        />
        <div className="px-2 py-4">
          {stats.data ? <VisitsChart report={stats.data} /> : <Spinner />}
        </div>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Breakdown title="Top 10 pays" rows={stats.data?.countries ?? []} kind="country" />
        <Breakdown title="Top 10 referers" rows={stats.data?.referers ?? []} kind="referer" />
      </div>
    </>
  );
}
