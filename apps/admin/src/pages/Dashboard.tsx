import { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from '@phosphor-icons/react';
import { rangeFromDays, useLinks, useStats, useSummary, useSystem } from '../lib/hooks';
import {
  BotToggle,
  Breakdown,
  ChartLegend,
  Kpi,
  PeriodTabs,
  VisitsChart,
} from '../components/StatsView';
import { Alert, Card, CardHeader, PageHeader, Select, buttonClass } from '../components/ui';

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
        actions={
          <>
            <BotToggle value={hideBots} onChange={setHideBots} />
            <Link to="/links/new" className={buttonClass('primary')}>
              <Plus aria-hidden /> Nouveau lien
            </Link>
          </>
        }
      />
      {system.data && !system.data.turnstileConfigured && (
        <div className="mb-8">
          <Alert tone="danger">
            Cloudflare Turnstile n’est pas configuré : les liens protégés restent verrouillés pour
            tout le monde. Renseignez TURNSTILE_SITE_KEY et TURNSTILE_SECRET_KEY.
          </Alert>
        </div>
      )}
      {system.data?.turnstileTestMode && (
        <div className="mb-8">
          <Alert>
            Turnstile utilise les clés de test de Cloudflare : la protection anti-bot est inactive.
          </Alert>
        </div>
      )}
      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        <Kpi label="Liens actifs" value={summary.data?.activeLinks} />
        <Kpi label="Visites ce mois-ci" value={summary.data?.visitsMonth} />
        <Kpi label="Visites au total" value={summary.data?.visitsTotal} />
        <Kpi label="Bloqués ce mois-ci" value={summary.data?.blockedMonth} />
      </div>
      <Card className="mt-10">
        <CardHeader
          title="Visites"
          actions={
            <>
              <Select
                aria-label="Lien affiché"
                className="w-full sm:w-56"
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
        <div className="px-2 pt-4">
          <VisitsChart report={stats.data} />
        </div>
        <ChartLegend />
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Breakdown title="Top 10 des pays" rows={stats.data?.countries} kind="country" />
        <Breakdown title="Top 10 des referers" rows={stats.data?.referers} kind="referer" />
      </div>
    </>
  );
}
