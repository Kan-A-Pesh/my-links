import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { rangeFromDays, useGroups, useLinks, useStats } from '../lib/hooks';
import { BotToggle, PeriodTabs, ReportBody, periodDays } from '../components/StatsView';
import { PageHeader, Select } from '../components/ui';

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const [hideBots, setHideBots] = useState(true);
  const links = useLinks();
  const groups = useGroups();
  const linkId = Number(params.get('link')) || undefined;
  const groupId = Number(params.get('group')) || undefined;
  const days = periodDays(params.get('days'));
  const stats = useStats({ ...rangeFromDays(days), linkId, groupId, hideBots });

  const scope = linkId ? `link:${linkId}` : groupId ? `group:${groupId}` : '';

  function update(next: { scope?: string; days?: number }) {
    const p = new URLSearchParams();
    const [kind, id] = (next.scope ?? scope).split(':');
    if (kind === 'link' && id) p.set('link', id);
    if (kind === 'group' && id) p.set('group', id);
    const d = next.days ?? days;
    if (d !== 30) p.set('days', String(d));
    setParams(p);
  }

  return (
    <>
      <PageHeader
        title="Statistiques"
        description="Par lien ou par groupe, sur la période choisie."
        actions={
          <>
            <Select
              aria-label="Périmètre"
              className="w-full sm:w-60"
              value={scope}
              onChange={(e) => update({ scope: e.target.value })}
            >
              <option value="">Tous les liens</option>
              {(groups.data?.length ?? 0) > 0 && (
                <optgroup label="Groupes">
                  {groups.data?.map((g) => (
                    <option key={g.id} value={`group:${g.id}`}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Liens">
                {links.data?.map((l) => (
                  <option key={l.id} value={`link:${l.id}`}>
                    {l.title || `${l.hostname}/${l.slug}`}
                  </option>
                ))}
              </optgroup>
            </Select>
            <PeriodTabs value={days} onChange={(d) => update({ days: d })} />
            <BotToggle value={hideBots} onChange={setHideBots} />
          </>
        }
      />
      <ReportBody report={stats.data} showPerLink={!linkId} />
    </>
  );
}
