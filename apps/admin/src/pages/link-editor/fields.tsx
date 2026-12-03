import { useState, type ReactNode } from 'react';
import { ShieldCheck, ShieldSlash } from '@phosphor-icons/react';
import { Button, Card, CardHeader, Input, SegmentedControl } from '../../components/ui';

export function Section({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} description={description} actions={actions} />
      <div className="flex flex-col gap-4 px-5 py-5">{children}</div>
    </Card>
  );
}

export function ProtectToggle({
  value,
  onChange,
  compact = false,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  compact?: boolean;
}) {
  return (
    <SegmentedControl
      legend="Visibilité pour les robots"
      iconOnly={compact}
      className="shrink-0"
      value={value ? 'protected' : 'public'}
      onChange={(v) => onChange(v === 'protected')}
      options={[
        {
          value: 'protected',
          label: 'Protégé',
          icon: <ShieldCheck aria-hidden />,
          activeClass: 'bg-success text-white',
        },
        { value: 'public', label: 'Public', icon: <ShieldSlash aria-hidden /> },
      ]}
    />
  );
}

export function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-[13px] font-medium">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-9 cursor-pointer rounded-lg border border-subtle bg-transparent p-0.5"
      />
      {label}
    </label>
  );
}

const regionNames = new Intl.DisplayNames(['fr'], { type: 'region' });

export function CountriesInput({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = useState('');
  function add() {
    const codes = text
      .toUpperCase()
      .split(/[\s,;]+/)
      .filter((c) => /^[A-Z]{2}$/.test(c));
    if (codes.length) onChange([...new Set([...value, ...codes])]);
    setText('');
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input
          placeholder="Codes pays ISO : FR, BE, CH…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          aria-label="Ajouter des pays"
        />
        <Button onClick={add}>Ajouter</Button>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== c))}
              className="rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent hover:bg-danger/15 hover:text-danger"
              title="Retirer"
            >
              {c} · {regionNames.of(c) ?? c} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
