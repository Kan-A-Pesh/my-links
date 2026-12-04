import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CaretDown, DotsSixVertical, Eye, EyeSlash, Plus, Trash } from '@phosphor-icons/react';
import { MediaInput } from '../../components/MediaInput';
import { Button, Field, IconButton, Input, cn } from '../../components/ui';

import type { ButtonForm } from './form';
import { ProtectToggle } from './fields';

export function ButtonEditor({
  b,
  onChange,
  onRemove,
}: {
  b: ButtonForm;
  /** Fields to change; merged into the current button, so late async updates (upload)
   * cannot overwrite edits made in the meantime. */
  onChange: (patch: Partial<ButtonForm>) => void;
  onRemove: () => void;
}) {
  const sortable = useSortable({ id: b.key });
  const [open, setOpen] = useState(!b.label);
  const [utmOpen, setUtmOpen] = useState(false);
  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  };
  return (
    <li
      ref={sortable.setNodeRef}
      style={style}
      className={cn(
        'rounded-lg border border-subtle bg-surface',
        sortable.isDragging && 'relative z-10 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.2)]',
      )}
    >
      <div className="flex items-center gap-2 px-2 py-2">
        <IconButton
          label={`Déplacer le bouton ${b.label || 'sans titre'}`}
          className="cursor-grab touch-none active:cursor-grabbing"
          {...sortable.attributes}
          {...sortable.listeners}
        >
          <DotsSixVertical aria-hidden />
        </IconButton>
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left text-sm font-medium"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {b.label || 'Nouveau bouton'}
          <span className="ml-2 text-[12px] font-normal text-muted">{b.url}</span>
        </button>
        <ProtectToggle compact value={b.protected} onChange={(v) => onChange({ protected: v })} />
        <IconButton
          label={b.visible ? 'Masquer le bouton' : 'Afficher le bouton'}
          onClick={() => onChange({ visible: !b.visible })}
        >
          {b.visible ? <Eye aria-hidden /> : <EyeSlash aria-hidden />}
        </IconButton>
        <IconButton label="Détails" onClick={() => setOpen(!open)}>
          <CaretDown
            aria-hidden
            className={cn('transition-transform duration-150', open && 'rotate-180')}
          />
        </IconButton>
        <IconButton label="Supprimer le bouton" className="hover:text-danger" onClick={onRemove}>
          <Trash aria-hidden />
        </IconButton>
      </div>
      {open && (
        <div className="flex flex-col gap-3 border-t border-subtle px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Texte" htmlFor={`${b.key}-label`}>
              <Input
                id={`${b.key}-label`}
                value={b.label}
                onChange={(e) => onChange({ label: e.target.value })}
              />
            </Field>
            <Field label="URL" htmlFor={`${b.key}-url`}>
              <Input
                id={`${b.key}-url`}
                placeholder="https://exemple.com/…"
                value={b.url}
                onChange={(e) => onChange({ url: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Vignette" htmlFor={`${b.key}-thumb`}>
            <MediaInput
              id={`${b.key}-thumb`}
              value={b.thumbnail}
              onChange={(v) => onChange({ thumbnail: v })}
            />
          </Field>
          <button
            type="button"
            className="flex items-center gap-1 self-start text-[13px] font-medium text-accent"
            onClick={() => setUtmOpen(!utmOpen)}
            aria-expanded={utmOpen}
          >
            <CaretDown
              aria-hidden
              className={cn('transition-transform duration-150', utmOpen && 'rotate-180')}
            />{' '}
            Pistage (UTM et paramètres)
          </button>
          {utmOpen && (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 sm:grid-cols-3">
                {(['source', 'medium', 'campaign', 'term', 'content'] as const).map((k) => (
                  <Field key={k} label={`utm_${k}`} htmlFor={`${b.key}-utm-${k}`}>
                    <Input
                      id={`${b.key}-utm-${k}`}
                      value={b.utm[k]}
                      onChange={(e) => onChange({ utm: { ...b.utm, [k]: e.target.value } })}
                    />
                  </Field>
                ))}
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-[13px] font-medium">Paramètres libres</p>
                {b.params.map((p, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      aria-label="Clé"
                      placeholder="ref…"
                      value={p.key}
                      onChange={(e) =>
                        onChange({
                          params: b.params.map((x, j) =>
                            j === i ? { ...x, key: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <Input
                      aria-label="Valeur"
                      placeholder="bio…"
                      value={p.value}
                      onChange={(e) =>
                        onChange({
                          params: b.params.map((x, j) =>
                            j === i ? { ...x, value: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <IconButton
                      label="Retirer le paramètre"
                      onClick={() => onChange({ params: b.params.filter((_, j) => j !== i) })}
                    >
                      <Trash aria-hidden />
                    </IconButton>
                  </div>
                ))}
                <Button
                  size="sm"
                  className="self-start"
                  onClick={() => onChange({ params: [...b.params, { key: '', value: '' }] })}
                >
                  <Plus aria-hidden /> Paramètre
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
