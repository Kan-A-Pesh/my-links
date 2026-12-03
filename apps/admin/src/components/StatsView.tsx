import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StatsBreakdown, StatsReport } from '@my-links/shared';
import { Card, CardHeader, Skeleton, cn } from './ui';

const nf = new Intl.NumberFormat('fr-FR');
const regionNames = new Intl.DisplayNames(['fr'], { type: 'region' });
const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const shortDayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Mobile',
  desktop: 'Ordinateur',
  tablet: 'Tablette',
  other: 'Autre',
};

export const PERIODS = [
  { days: 7, label: '7 jours' },
  { days: 30, label: '30 jours' },
  { days: 90, label: '90 jours' },
  { days: 365, label: '12 mois' },
];

export function PeriodTabs({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <div
      className="flex rounded-lg border border-subtle bg-surface p-0.5"
      role="radiogroup"
      aria-label="Période"
    >
      {PERIODS.map((p) => (
        <button
          key={p.days}
          type="button"
          role="radio"
          aria-checked={value === p.days}
          onClick={() => onChange(p.days)}
          className={cn(
            'h-8 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,color] duration-150',
            value === p.days ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg',
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | undefined;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1 border-l border-subtle pl-4">
      <p className="text-[13px] text-muted">{label}</p>
      {value === undefined ? (
        <Skeleton className="my-1 h-8 w-20" />
      ) : (
        <p className="tabular text-[30px] leading-10 font-semibold">{nf.format(value)}</p>
      )}
      {hint && <p className="text-[12px] text-pretty text-muted">{hint}</p>}
    </div>
  );
}

function day(d: unknown, f: Intl.DateTimeFormat) {
  return typeof d === 'string' ? f.format(new Date(`${d}T00:00:00Z`)) : '';
}

export function VisitsChart({ report }: { report: StatsReport | undefined }) {
  if (!report) return <Skeleton className="h-72 w-full" />;
  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Courbe des visites, clics et tentatives bloquées par jour"
    >
      <ResponsiveContainer>
        <AreaChart data={report.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={(d) => day(d, shortDayFormat)}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            minTickGap={28}
          />
          <YAxis
            allowDecimals={false}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              fontSize: 13,
              color: 'var(--text)',
            }}
            labelFormatter={(d) => day(d, dayFormat)}
          />
          <Area
            type="monotone"
            dataKey="visits"
            name="Visites"
            stroke="var(--accent)"
            strokeWidth={2}
            fill="var(--accent)"
            fillOpacity={0.08}
          />
          <Area
            type="monotone"
            dataKey="clicks"
            name="Clics"
            stroke="var(--success)"
            strokeWidth={1.5}
            fill="transparent"
          />
          <Area
            type="monotone"
            dataKey="blocked"
            name="Bloqués"
            stroke="var(--danger)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            fill="transparent"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend() {
  const items = [
    { label: 'Visites', color: 'var(--accent)', dashed: false },
    { label: 'Clics', color: 'var(--success)', dashed: false },
    { label: 'Bloqués', color: 'var(--danger)', dashed: true },
  ];
  return (
    <ul className="flex flex-wrap gap-4 px-5 pb-4 text-[12px] text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span
            aria-hidden
            className="h-0 w-4 border-t-2"
            style={{ borderColor: i.color, borderStyle: i.dashed ? 'dashed' : 'solid' }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function breakdownLabel(kind: 'country' | 'referer' | 'device', key: string) {
  if (kind === 'device') return DEVICE_LABELS[key] ?? key;
  if (kind === 'country') return regionNames.of(key) ?? key;
  return key;
}

export function Breakdown({
  title,
  rows,
  kind,
}: {
  title: string;
  rows: StatsBreakdown[] | undefined;
  kind: 'country' | 'referer' | 'device';
}) {
  const max = Math.max(1, ...(rows ?? []).map((r) => r.count));
  return (
    <Card>
      <CardHeader title={title} />
      {!rows ? (
        <div className="flex flex-col gap-3 px-5 py-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-5" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">Aucune visite sur la période.</p>
      ) : (
        <ul className="flex flex-col gap-3 px-5 py-4">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-baseline gap-2">
                  {kind === 'country' && (
                    <span className="w-6 shrink-0 font-mono text-[12px] text-muted">{r.key}</span>
                  )}
                  <span className="truncate">{breakdownLabel(kind, r.key)}</span>
                </span>
                <span className="tabular shrink-0 text-muted">{nf.format(r.count)}</span>
              </div>
              <div className="h-1 rounded-full bg-surface-2" aria-hidden>
                <div
                  className="h-1 rounded-full bg-[var(--muted)] opacity-50"
                  style={{ width: `${(r.count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ReportBody({
  report,
  showPerLink = true,
}: {
  report: StatsReport | undefined;
  showPerLink?: boolean;
}) {
  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-6 sm:grid-cols-3">
        <Kpi label="Visites" value={report?.totals.visits} />
        <Kpi label="Clics" value={report?.totals.clicks} />
        <Kpi
          label="Tentatives bloquées"
          value={report?.totals.blocked}
          hint="Robots arrêtés par la protection"
        />
      </div>
      <Card>
        <CardHeader title="Évolution par jour" />
        <div className="px-2 pt-4">
          <VisitsChart report={report} />
        </div>
        <ChartLegend />
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Breakdown title="Pays" rows={report?.countries} kind="country" />
        <Breakdown title="Referers" rows={report?.referers} kind="referer" />
        <Breakdown title="Appareils" rows={report?.devices} kind="device" />
      </div>
      {showPerLink && report && (
        <Card className="overflow-hidden">
          <CardHeader title="Par lien" />
          {report.perLink.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">
              Aucune visite sur la période.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-[12px] text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-medium">
                      Lien
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">
                      Visites
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">
                      Clics
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">
                      Bloqués
                    </th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {report.perLink.map((r) => (
                    <tr key={r.linkId} className="border-t border-subtle">
                      <td className="max-w-64 truncate px-5 py-3">{r.label}</td>
                      <td className="px-5 py-3 text-right">{nf.format(r.visits)}</td>
                      <td className="px-5 py-3 text-right">{nf.format(r.clicks)}</td>
                      <td className="px-5 py-3 text-right text-muted">{nf.format(r.blocked)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export function BotToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-subtle bg-surface px-3 text-[13px] font-medium">
      <input
        type="checkbox"
        className="size-4 accent-[var(--accent)]"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      Masquer les bots
    </label>
  );
}
