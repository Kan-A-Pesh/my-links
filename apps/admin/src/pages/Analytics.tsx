import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { rangeFromDays, useGroups, useLinks, useStats } from '../lib/hooks';
import { BotToggle, PeriodTabs, ReportBody } from '../components/StatsView';
import { PageHeader, Select } from '../components/ui';

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const [days, setDays] = useState(30);
  const [hideBots, setHideBots] = useState(true);
  const links = useLinks();
  const groups = useGroups();
  const linkId = Number(params.get('link')) || undefined;
  const groupId = Number(params.get('group')) || undefined;
  const stats = useStats({ ...rangeFromDays(days), linkId, groupId, hideBots });

  const scope = linkId ? `link:${linkId}` : groupId ? `group:${groupId}` : '';
  function setScope(v: string) {
    const [kind, id] = v.split(':');
    setParams(kind === 'link' ? { link: id ?? '' } : kind === 'group' ? { group: id ?? '' } : {});
  }

  return (
    <>
      <PageHeader
        title="Statistiques"
        description="Analytics par lien ou par groupe"
        actions={
          <>
            <Select
              aria-label="Périmètre"
              className="h-10 w-60"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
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
            <PeriodTabs value={days} onChange={setDays} />
            <BotToggle value={hideBots} onChange={setHideBots} />
          </>
        }
      />
      <ReportBody report={stats.data} loading={stats.isPending} showPerLink={!linkId} />
    </>
  );
}
