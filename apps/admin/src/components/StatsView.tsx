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
import { Card, CardHeader, Spinner, cx } from './ui';

const nf = new Intl.NumberFormat('fr-FR');
const regionNames = new Intl.DisplayNames(['fr'], { type: 'region' });

function countryLabel(code: string) {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function flag(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Mobile',
  desktop: 'Ordinateur',
  tablet: 'Tablette',
  other: 'Autre',
};

export const PERIODS = [
  { days: 7, label: '7 j' },
  { days: 30, label: '30 j' },
  { days: 90, label: '90 j' },
  { days: 365, label: '12 mois' },
];

export function PeriodTabs({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <div
      className="flex rounded-xl border border-subtle bg-surface p-1"
      role="tablist"
      aria-label="Période"
    >
      {PERIODS.map((p) => (
        <button
          key={p.days}
          type="button"
          role="tab"
          aria-selected={value === p.days}
          onClick={() => onChange(p.days)}
          className={cx(
            'rounded-lg px-3 py-1 text-[13px] font-medium whitespace-nowrap transition-colors duration-150',
            value === p.days ? 'bg-accent text-white' : 'text-muted hover:text-fg',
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
    <Card className="px-5 py-4">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className="tabular mt-1 text-[28px] font-semibold tracking-tight">
        {value === undefined ? '—' : nf.format(value)}
      </p>
      {hint && <p className="text-[12px] text-muted">{hint}</p>}
    </Card>
  );
}

function shortDay(day: string) {
  const [, m, d] = day.split('-');
  return `${d}/${m}`;
}

export function VisitsChart({ report }: { report: StatsReport }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <AreaChart data={report.series} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="visits" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={shortDay}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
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
              borderRadius: 12,
              fontSize: 13,
            }}
            labelFormatter={(d) =>
              typeof d === 'string'
                ? new Date(`${d}T00:00:00Z`).toLocaleDateString('fr-FR', {
                    day: 'numeric',
                    month: 'long',
                  })
                : ''
            }
          />
          <Area
            type="monotone"
            dataKey="visits"
            name="Visites"
            stroke="var(--color-accent)"
            strokeWidth={2}
            fill="url(#visits)"
          />
          <Area
            type="monotone"
            dataKey="clicks"
            name="Clics"
            stroke="var(--color-success)"
            strokeWidth={2}
            fill="transparent"
          />
          <Area
            type="monotone"
            dataKey="blocked"
            name="Bloqués"
            stroke="var(--color-danger)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            fill="transparent"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Breakdown({
  title,
  rows,
  kind,
}: {
  title: string;
  rows: StatsBreakdown[];
  kind: 'country' | 'referer' | 'device';
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card>
      <CardHeader title={title} />
      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted">Aucune donnée sur la période.</p>
      ) : (
        <ul className="flex flex-col gap-2 px-5 py-4">
          {rows.map((r) => (
            <li
              key={r.key}
              className="relative flex items-center justify-between gap-3 overflow-hidden rounded-lg px-3 py-2 text-sm"
            >
              <span
                className="absolute inset-y-0 left-0 rounded-lg bg-accent-soft"
                style={{ width: `${(r.count / max) * 100}%` }}
                aria-hidden
              />
              <span className="relative truncate">
                {kind === 'country'
                  ? `${flag(r.key)} ${countryLabel(r.key)}`
                  : kind === 'device'
                    ? (DEVICE_LABELS[r.key] ?? r.key)
                    : r.key}
              </span>
              <span className="tabular relative font-medium">{nf.format(r.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ReportBody({
  report,
  loading,
  showPerLink = true,
}: {
  report: StatsReport | undefined;
  loading: boolean;
  showPerLink?: boolean;
}) {
  if (loading || !report) return <Spinner />;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label="Visites" value={report.totals.visits} />
        <Kpi label="Clics" value={report.totals.clicks} />
        <Kpi
          label="Tentatives bloquées"
          value={report.totals.blocked}
          hint="Robots arrêtés par la protection"
        />
      </div>
      <Card>
        <CardHeader
          title="Évolution"
          description="Visites, clics et tentatives bloquées par jour"
        />
        <div className="px-2 py-4">
          <VisitsChart report={report} />
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Breakdown title="Top 10 pays" rows={report.countries} kind="country" />
        <Breakdown title="Top 10 referers" rows={report.referers} kind="referer" />
        <Breakdown title="Appareils" rows={report.devices} kind="device" />
      </div>
      {showPerLink && (
        <Card>
          <CardHeader title="Par lien" />
          {report.perLink.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">
              Aucune visite sur la période.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-[12px] tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-5 py-2 font-medium">Lien</th>
                  <th className="px-5 py-2 text-right font-medium">Visites</th>
                  <th className="px-5 py-2 text-right font-medium">Clics</th>
                  <th className="px-5 py-2 text-right font-medium">Bloqués</th>
                </tr>
              </thead>
              <tbody>
                {report.perLink.map((r) => (
                  <tr key={r.linkId} className="border-t border-subtle">
                    <td className="px-5 py-2.5">{r.label}</td>
                    <td className="tabular px-5 py-2.5 text-right">{nf.format(r.visits)}</td>
                    <td className="tabular px-5 py-2.5 text-right">{nf.format(r.clicks)}</td>
                    <td className="tabular px-5 py-2.5 text-right">{nf.format(r.blocked)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}

export function BotToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-subtle bg-surface px-3 py-1.5 text-[13px] font-medium">
      <input
        type="checkbox"
        className="accent-[var(--color-accent)]"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      Masquer bots et visiteurs suspects
    </label>
  );
}
