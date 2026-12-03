import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowLeft,
  CaretDown,
  Crown,
  DiscordLogo,
  DotsSixVertical,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  FacebookLogo,
  Globe,
  InstagramLogo,
  Plus,
  ShieldCheck,
  ShieldSlash,
  SnapchatLogo,
  SpotifyLogo,
  TelegramLogo,
  ThreadsLogo,
  TiktokLogo,
  Trash,
  TwitchLogo,
  XLogo,
  YoutubeLogo,
  type Icon,
} from '@phosphor-icons/react';
import {
  BACKGROUND_TYPES,
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  landingSchema,
  utmSchema,
  type GeoMode,
  type Landing,
  type Link,
  type LinkType,
  type SocialNetwork,
  type Utm,
} from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, linkUrl, useDomains, useGroups, useSystem } from '../lib/hooks';
import { MediaInput } from '../components/MediaInput';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  IconButton,
  Input,
  PageHeader,
  Select,
  Spinner,
  Switch,
  Textarea,
  cn,
  useConfirm,
} from '../components/ui';

/* ------------------------------------------------------------------ */
/* Form model                                                         */
/* ------------------------------------------------------------------ */

let seq = 0;
const nextKey = () => `k${++seq}`;

interface ButtonForm {
  key: string;
  id?: number;
  label: string;
  url: string;
  thumbnail: string | null;
  visible: boolean;
  protected: boolean;
  utm: Utm;
  params: { key: string; value: string }[];
}

interface SocialForm {
  key: string;
  id?: number;
  network: SocialNetwork;
  url: string;
  protected: boolean;
}

interface FormState {
  domainId: number | null;
  slug: string;
  type: LinkType;
  title: string;
  note: string;
  enabled: boolean;
  groupId: number | null;
  protected: boolean;
  targetUrl: string;
  geoMode: GeoMode;
  geoCountries: string[];
  geoFallbackUrl: string;
  hasPassword: boolean;
  password: string | null | undefined;
  metaTitle: string;
  metaDescription: string;
  metaImage: string | null;
  landing: Landing;
  buttons: ButtonForm[];
  socials: SocialForm[];
}

function emptyForm(): FormState {
  return {
    domainId: null,
    slug: '',
    type: 'landing',
    title: '',
    note: '',
    enabled: true,
    groupId: null,
    protected: true,
    targetUrl: '',
    geoMode: 'off',
    geoCountries: [],
    geoFallbackUrl: '',
    hasPassword: false,
    password: undefined,
    metaTitle: '',
    metaDescription: '',
    metaImage: null,
    landing: landingSchema.parse({}),
    buttons: [],
    socials: [],
  };
}

function fromLink(l: Link): FormState {
  return {
    domainId: l.domainId,
    slug: l.slug,
    type: l.type,
    title: l.title,
    note: l.note,
    enabled: l.enabled,
    groupId: l.groupId,
    protected: l.protected,
    targetUrl: l.targetUrl ?? '',
    geoMode: l.geoMode,
    geoCountries: l.geoCountries,
    geoFallbackUrl: l.geoFallbackUrl ?? '',
    hasPassword: l.hasPassword,
    password: undefined,
    metaTitle: l.metaTitle,
    metaDescription: l.metaDescription,
    metaImage: l.metaImage,
    landing: l.landing,
    buttons: l.buttons.map((b) => ({ ...b, key: nextKey() })),
    socials: l.socials.map((s) => ({ ...s, key: nextKey() })),
  };
}

function toPayload(f: FormState) {
  return {
    domainId: f.domainId,
    slug: f.slug.trim(),
    type: f.type,
    title: f.title,
    note: f.note,
    enabled: f.enabled,
    groupId: f.groupId,
    protected: f.protected,
    targetUrl: f.type === 'direct' ? f.targetUrl.trim() || null : null,
    geoMode: f.geoMode,
    geoCountries: f.geoCountries,
    geoFallbackUrl: f.geoFallbackUrl.trim() || null,
    ...(f.password !== undefined ? { password: f.password } : {}),
    metaTitle: f.metaTitle,
    metaDescription: f.metaDescription,
    metaImage: f.metaImage,
    landing: f.landing,
    buttons: f.buttons.map(({ key: _key, ...b }) => b),
    socials: f.socials.map(({ key: _key, ...s }) => s),
  };
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                       */
/* ------------------------------------------------------------------ */

function Section({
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

function ProtectToggle({
  value,
  onChange,
  compact = false,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  compact?: boolean;
}) {
  const name = useId();
  const options = [
    {
      checked: value,
      set: true,
      label: 'Protégé',
      Glyph: ShieldCheck,
      active: 'bg-success text-white',
    },
    {
      checked: !value,
      set: false,
      label: 'Public',
      Glyph: ShieldSlash,
      active: 'bg-surface text-fg',
    },
  ];
  return (
    <fieldset className="flex shrink-0 rounded-lg border border-subtle bg-surface-2 p-0.5 text-[12px] font-medium">
      <legend className="sr-only">Visibilité pour les robots</legend>
      {options.map((o) => (
        <label
          key={o.label}
          title={o.label}
          className={cn(
            'flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 transition-[background-color,color] duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent)]',
            o.checked ? o.active : 'text-muted hover:text-fg',
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={o.checked}
            onChange={() => onChange(o.set)}
          />
          <o.Glyph aria-hidden />
          <span className={compact ? 'sr-only' : undefined}>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function ColorInput({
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

function CountriesInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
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

function ButtonEditor({
  b,
  onChange,
  onRemove,
}: {
  b: ButtonForm;
  onChange: (b: ButtonForm) => void;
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
        <button
          type="button"
          aria-label="Déplacer le bouton"
          className="grid size-8 cursor-grab place-items-center rounded-lg text-muted hover:bg-surface-2"
          {...sortable.attributes}
          {...sortable.listeners}
        >
          <DotsSixVertical aria-hidden />
        </button>
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left text-sm font-medium"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {b.label || 'Nouveau bouton'}
          <span className="ml-2 text-[12px] font-normal text-muted">{b.url}</span>
        </button>
        <ProtectToggle
          compact
          value={b.protected}
          onChange={(v) => onChange({ ...b, protected: v })}
        />
        <IconButton
          label={b.visible ? 'Masquer le bouton' : 'Afficher le bouton'}
          onClick={() => onChange({ ...b, visible: !b.visible })}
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
                onChange={(e) => onChange({ ...b, label: e.target.value })}
              />
            </Field>
            <Field label="URL" htmlFor={`${b.key}-url`}>
              <Input
                id={`${b.key}-url`}
                placeholder="https://exemple.com/…"
                value={b.url}
                onChange={(e) => onChange({ ...b, url: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Vignette" htmlFor={`${b.key}-thumb`}>
            <MediaInput
              id={`${b.key}-thumb`}
              value={b.thumbnail}
              onChange={(v) => onChange({ ...b, thumbnail: v })}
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
                      onChange={(e) => onChange({ ...b, utm: { ...b.utm, [k]: e.target.value } })}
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
                          ...b,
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
                          ...b,
                          params: b.params.map((x, j) =>
                            j === i ? { ...x, value: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <IconButton
                      label="Retirer le paramètre"
                      onClick={() => onChange({ ...b, params: b.params.filter((_, j) => j !== i) })}
                    >
                      <Trash aria-hidden />
                    </IconButton>
                  </div>
                ))}
                <Button
                  size="sm"
                  className="self-start"
                  onClick={() => onChange({ ...b, params: [...b.params, { key: '', value: '' }] })}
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

const PREVIEW_ICONS: Record<SocialNetwork, Icon> = {
  instagram: InstagramLogo,
  tiktok: TiktokLogo,
  telegram: TelegramLogo,
  x: XLogo,
  youtube: YoutubeLogo,
  snapchat: SnapchatLogo,
  facebook: FacebookLogo,
  threads: ThreadsLogo,
  twitch: TwitchLogo,
  discord: DiscordLogo,
  onlyfans: Crown,
  fansly: Crown,
  spotify: SpotifyLogo,
  email: EnvelopeSimple,
  website: Globe,
};

function SocialPreviewIcon({ network }: { network: SocialNetwork }) {
  const Glyph = PREVIEW_ICONS[network];
  return (
    <span
      className="grid size-8 place-items-center rounded-full bg-white/15"
      title={SOCIAL_LABELS[network]}
    >
      <Glyph size={15} weight="fill" aria-label={SOCIAL_LABELS[network]} />
    </span>
  );
}

function Preview({ f }: { f: FormState }) {
  const l = f.landing;
  const bg = l.background;
  const bgStyle =
    bg.type === 'gradient'
      ? { background: `linear-gradient(${bg.angle}deg, ${bg.color}, ${bg.color2})` }
      : { background: bg.color };
  return (
    <div
      className="relative mx-auto h-[600px] w-[300px] overflow-hidden rounded-[2rem] border-8 border-[var(--sidebar)]"
      style={{ color: l.textColor }}
    >
      <div className="absolute inset-0" style={bgStyle} />
      {(bg.type === 'image' || bg.type === 'video') &&
        bg.media &&
        (bg.type === 'image' ? (
          <img
            src={bg.media}
            alt=""
            className="absolute inset-0 size-full scale-110 object-cover"
            style={{ filter: `blur(${bg.blur}px)` }}
          />
        ) : (
          <video
            src={bg.media}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 size-full scale-110 object-cover"
            style={{ filter: `blur(${bg.blur}px)` }}
          />
        ))}
      <div className="absolute inset-0 bg-[rgba(5,8,25,0.35)]" />
      <div className="relative flex h-full flex-col items-center gap-3 overflow-y-auto px-4 py-8">
        {l.avatar ? (
          <img
            src={l.avatar}
            alt=""
            className="size-20 rounded-full border-2 border-white/80 object-cover"
          />
        ) : (
          <div className="size-20 rounded-full bg-white/20" />
        )}
        <p className="text-center text-[17px] font-bold">{l.name || 'Votre nom'}</p>
        {l.bio && <p className="text-center text-[13px] whitespace-pre-line opacity-90">{l.bio}</p>}
        {f.socials.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {f.socials.map((s) => (
              <SocialPreviewIcon key={s.key} network={s.network} />
            ))}
          </div>
        )}
        <div className="flex w-full flex-col gap-2.5">
          {f.buttons
            .filter((b) => b.visible)
            .map((b) => (
              <div
                key={b.key}
                className="relative flex min-h-12 items-center justify-center rounded-xl px-12 text-center text-[13px] font-semibold"
                style={{ background: l.buttonColor, color: l.buttonTextColor }}
              >
                {b.thumbnail && (
                  <img
                    src={b.thumbnail}
                    alt=""
                    className="absolute left-1.5 size-9 rounded-lg object-cover outline outline-1 -outline-offset-1 outline-white/10"
                  />
                )}
                {b.label || 'Bouton'}
                {b.protected && (
                  <ShieldCheck className="absolute right-3 opacity-80" aria-label="Protégé" />
                )}
              </div>
            ))}
        </div>
      </div>
      {l.sensitiveWarning && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white">
          18+
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

export function LinkEditorPage() {
  const { id } = useParams();
  // A fresh editor per link: switching from one link to another must not keep stale state.
  return <LinkEditor key={id ?? 'new'} id={id} />;
}

function LinkEditor({ id }: { id: string | undefined }) {
  const linkId = id ? Number(id) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const domains = useDomains();
  const groups = useGroups();
  const system = useSystem();
  const existing = useQuery({
    queryKey: ['link', linkId],
    queryFn: () => api.get<Link>(`/links/${linkId}`),
    enabled: linkId !== null,
  });
  const [f, setF] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();

  // Serialized payload of the last loaded/saved state, to detect unsaved edits.
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const snapshot = useMemo(() => JSON.stringify(toPayload(f)), [f]);
  const dirty = savedSnapshot !== null && snapshot !== savedSnapshot;

  function load(next: FormState) {
    setF(next);
    setSavedSnapshot(JSON.stringify(toPayload(next)));
  }

  useEffect(() => {
    if (existing.data) load(fromLink(existing.data));
  }, [existing.data]);
  useEffect(() => {
    const first = domains.data?.[0];
    if (linkId === null && first && savedSnapshot === null)
      load({ ...emptyForm(), domainId: first.id });
  }, [domains.data, linkId, savedSnapshot]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const setLanding = <K extends keyof Landing>(k: K, v: Landing[K]) =>
    setF((s) => ({ ...s, landing: { ...s.landing, [k]: v } }));
  const setBg = <K extends keyof Landing['background']>(k: K, v: Landing['background'][K]) =>
    setF((s) => ({
      ...s,
      landing: { ...s.landing, background: { ...s.landing.background, [k]: v } },
    }));

  const host = domains.data?.find((d) => d.id === f.domainId)?.hostname ?? '';
  const protectedItems = useMemo(
    () => f.buttons.filter((b) => b.protected).length + f.socials.filter((s) => s.protected).length,
    [f.buttons, f.socials],
  );

  function onButtonsDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setF((s) => {
      const from = s.buttons.findIndex((b) => b.key === active.id);
      const to = s.buttons.findIndex((b) => b.key === over.id);
      return { ...s, buttons: arrayMove(s.buttons, from, to) };
    });
  }

  function setAllProtected(v: boolean) {
    setF((s) => ({
      ...s,
      buttons: s.buttons.map((b) => ({ ...b, protected: v })),
      socials: s.socials.map((x) => ({ ...x, protected: v })),
    }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const payload = toPayload(f);
      const saved = linkId
        ? await api.put<Link>(`/links/${linkId}`, payload)
        : await api.post<Link>('/links', payload);
      await qc.invalidateQueries({ queryKey: keys.links });
      qc.setQueryData(['link', saved.id], saved);
      load(fromLink(saved));
      if (!linkId) navigate(`/links/${saved.id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if ((linkId !== null && existing.isPending) || domains.isPending) return <Spinner />;
  if (linkId !== null && existing.isError) return <Alert tone="danger">Lien introuvable.</Alert>;

  if ((domains.data?.length ?? 0) === 0) {
    return (
      <>
        <PageHeader title="Nouveau lien" />
        <Alert>
          Ajoutez d’abord un domaine dans la section Domaines (réservé aux administrateurs).
        </Alert>
      </>
    );
  }

  async function back() {
    if (
      dirty &&
      !(await confirm.ask({
        title: 'Quitter sans enregistrer ?',
        message: 'Vos modifications sur ce lien seront perdues.',
        confirmLabel: 'Quitter sans enregistrer',
      }))
    ) {
      return;
    }
    navigate('/links');
  }

  const saveBar = (
    <>
      {dirty && <Badge tone="warning">Non enregistré</Badge>}
      <Button variant="ghost" onClick={back}>
        <ArrowLeft aria-hidden /> Retour
      </Button>
      <Button variant="primary" loading={saving} onClick={save}>
        {linkId ? 'Enregistrer les modifications' : 'Créer le lien'}
      </Button>
    </>
  );

  return (
    <>
      <PageHeader
        title={linkId ? f.title || `/${f.slug}` : 'Nouveau lien'}
        description={host && f.slug ? linkUrl({ hostname: host, slug: f.slug }) : undefined}
        actions={saveBar}
      />
      {error && (
        <div className="mb-5">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          <Section title="Général">
            <div
              className="flex rounded-lg border border-subtle bg-surface-2 p-0.5"
              role="radiogroup"
              aria-label="Type de lien"
            >
              {(['landing', 'direct'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={f.type === t}
                  onClick={() => set('type', t)}
                  className={cn(
                    'flex-1 rounded-lg py-2 text-sm font-medium transition-colors duration-150',
                    f.type === t ? 'bg-surface text-fg' : 'text-muted hover:text-fg',
                  )}
                >
                  {t === 'landing' ? 'Landing page' : 'Lien direct'}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Field label="Domaine" htmlFor="domain">
                <Select
                  id="domain"
                  value={f.domainId ?? ''}
                  onChange={(e) => set('domainId', Number(e.target.value))}
                >
                  {domains.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.hostname}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Slug" htmlFor="slug" hint="Lettres, chiffres, - et _">
                <Input
                  id="slug"
                  placeholder="mon-lien…"
                  value={f.slug}
                  onChange={(e) => set('slug', e.target.value)}
                />
              </Field>
              <Field label="Nom interne" htmlFor="title">
                <Input id="title" value={f.title} onChange={(e) => set('title', e.target.value)} />
              </Field>
              <Field label="Groupe" htmlFor="group">
                <Select
                  id="group"
                  value={f.groupId ?? ''}
                  onChange={(e) => set('groupId', e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Sans groupe</option>
                  {groups.data?.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Note interne" htmlFor="note">
              <Textarea
                id="note"
                rows={2}
                value={f.note}
                onChange={(e) => set('note', e.target.value)}
              />
            </Field>
            {f.type === 'direct' && (
              <Field label="URL de destination" htmlFor="target">
                <Input
                  id="target"
                  placeholder="https://exemple.com/…"
                  value={f.targetUrl}
                  onChange={(e) => set('targetUrl', e.target.value)}
                />
              </Field>
            )}
            <Switch
              label="Lien actif"
              description="Un lien désactivé répond comme un lien inconnu."
              checked={f.enabled}
              onChange={(v) => set('enabled', v)}
            />
          </Section>

          <Section
            title="Protection anti-bot"
            description="Un élément protégé n’apparaît jamais dans le code de la page : il est révélé après une vérification Cloudflare Turnstile invisible, la même pour tous les visiteurs."
            actions={
              f.type === 'landing' ? (
                <Badge tone={protectedItems ? 'success' : 'neutral'}>
                  {protectedItems} protégé{protectedItems > 1 ? 's' : ''}
                </Badge>
              ) : undefined
            }
          >
            {system.data && !system.data.turnstileConfigured && (
              <Alert tone="danger">
                Turnstile n’est pas configuré : les éléments protégés resteront verrouillés.
              </Alert>
            )}
            {f.type === 'direct' ? (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Destination</p>
                  <p className="text-[13px] text-muted">
                    {f.protected
                      ? 'Page de vérification puis redirection : les robots ne voient jamais l’URL.'
                      : 'Redirection immédiate, visible par tous.'}
                  </p>
                </div>
                <ProtectToggle value={f.protected} onChange={(v) => set('protected', v)} />
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] text-muted">
                  Réglez chaque bouton et réseau social ci-dessous, ou appliquez à tous :
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => setAllProtected(true)}>
                    <ShieldCheck aria-hidden /> Tout protéger
                  </Button>
                  <Button size="sm" onClick={() => setAllProtected(false)}>
                    <ShieldSlash aria-hidden /> Tout rendre public
                  </Button>
                </div>
              </div>
            )}
          </Section>

          {f.type === 'landing' && (
            <>
              <Section title="Profil">
                <Field label="Photo de profil" htmlFor="avatar">
                  <MediaInput
                    id="avatar"
                    value={f.landing.avatar}
                    onChange={(v) => setLanding('avatar', v)}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nom affiché" htmlFor="name">
                    <Input
                      id="name"
                      value={f.landing.name}
                      onChange={(e) => setLanding('name', e.target.value)}
                    />
                  </Field>
                  <div className="flex items-end pb-2">
                    <Switch
                      label="Badge vérifié"
                      checked={f.landing.verified}
                      onChange={(v) => setLanding('verified', v)}
                    />
                  </div>
                </div>
                <Field label="Bio" htmlFor="bio">
                  <Textarea
                    id="bio"
                    rows={3}
                    value={f.landing.bio}
                    onChange={(e) => setLanding('bio', e.target.value)}
                  />
                </Field>
                <Switch
                  label="Avertissement 18+ / contenu sensible"
                  description="Écran de confirmation d’âge avant l’affichage des liens."
                  checked={f.landing.sensitiveWarning}
                  onChange={(v) => setLanding('sensitiveWarning', v)}
                />
              </Section>

              <Section title="Apparence">
                <Field label="Fond" htmlFor="bg-type">
                  <Select
                    id="bg-type"
                    value={f.landing.background.type}
                    onChange={(e) =>
                      setBg('type', BACKGROUND_TYPES.find((t) => t === e.target.value) ?? 'color')
                    }
                  >
                    <option value="color">Couleur unie</option>
                    <option value="gradient">Dégradé</option>
                    <option value="image">Image</option>
                    <option value="video">Vidéo</option>
                  </Select>
                </Field>
                <div className="flex flex-wrap gap-5">
                  <ColorInput
                    label={
                      f.landing.background.type === 'gradient' ? 'Couleur 1' : 'Couleur de fond'
                    }
                    value={f.landing.background.color}
                    onChange={(v) => setBg('color', v)}
                  />
                  {f.landing.background.type === 'gradient' && (
                    <ColorInput
                      label="Couleur 2"
                      value={f.landing.background.color2}
                      onChange={(v) => setBg('color2', v)}
                    />
                  )}
                  <ColorInput
                    label="Boutons"
                    value={f.landing.buttonColor}
                    onChange={(v) => setLanding('buttonColor', v)}
                  />
                  <ColorInput
                    label="Texte des boutons"
                    value={f.landing.buttonTextColor}
                    onChange={(v) => setLanding('buttonTextColor', v)}
                  />
                  <ColorInput
                    label="Texte"
                    value={f.landing.textColor}
                    onChange={(v) => setLanding('textColor', v)}
                  />
                </div>
                {f.landing.background.type === 'gradient' && (
                  <Field label={`Angle : ${f.landing.background.angle}°`} htmlFor="angle">
                    <input
                      id="angle"
                      type="range"
                      min={0}
                      max={360}
                      value={f.landing.background.angle}
                      onChange={(e) => setBg('angle', Number(e.target.value))}
                      className="accent-[var(--color-accent)]"
                    />
                  </Field>
                )}
                {(f.landing.background.type === 'image' ||
                  f.landing.background.type === 'video') && (
                  <>
                    <Field
                      label={
                        f.landing.background.type === 'image'
                          ? 'Image de fond'
                          : 'Vidéo de fond (MP4 ou WebM)'
                      }
                      htmlFor="bg-media"
                    >
                      <MediaInput
                        id="bg-media"
                        value={f.landing.background.media}
                        onChange={(v) => setBg('media', v)}
                        accept={
                          f.landing.background.type === 'video' ? 'video/mp4,video/webm' : undefined
                        }
                      />
                    </Field>
                    <Field label={`Flou : ${f.landing.background.blur}px`} htmlFor="blur">
                      <input
                        id="blur"
                        type="range"
                        min={0}
                        max={40}
                        value={f.landing.background.blur}
                        onChange={(e) => setBg('blur', Number(e.target.value))}
                        className="accent-[var(--color-accent)]"
                      />
                    </Field>
                  </>
                )}
              </Section>

              <Section
                title="Réseaux sociaux"
                actions={
                  <Button
                    size="sm"
                    onClick={() =>
                      set('socials', [
                        ...f.socials,
                        { key: nextKey(), network: 'instagram', url: '', protected: true },
                      ])
                    }
                  >
                    <Plus aria-hidden /> Ajouter
                  </Button>
                }
              >
                {f.socials.length === 0 && (
                  <p className="text-sm text-muted">
                    Aucun réseau social. Les icônes s’affichent sous la bio.
                  </p>
                )}
                {f.socials.map((s, i) => (
                  <div
                    key={s.key}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:grid-cols-[9rem_minmax(0,1fr)_auto_auto]"
                  >
                    <Select
                      aria-label="Réseau"
                      className="col-span-3 sm:col-span-1"
                      value={s.network}
                      onChange={(e) => {
                        const network =
                          SOCIAL_NETWORKS.find((n) => n === e.target.value) ?? 'website';
                        set(
                          'socials',
                          f.socials.map((x, j) => (j === i ? { ...x, network } : x)),
                        );
                      }}
                    >
                      {SOCIAL_NETWORKS.map((n) => (
                        <option key={n} value={n}>
                          {SOCIAL_LABELS[n]}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label="URL"
                      placeholder={
                        s.network === 'email' ? 'mailto:vous@exemple.com' : 'https://exemple.com/…'
                      }
                      value={s.url}
                      onChange={(e) =>
                        set(
                          'socials',
                          f.socials.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)),
                        )
                      }
                    />
                    <ProtectToggle
                      compact
                      value={s.protected}
                      onChange={(v) =>
                        set(
                          'socials',
                          f.socials.map((x, j) => (j === i ? { ...x, protected: v } : x)),
                        )
                      }
                    />
                    <IconButton
                      label="Retirer"
                      className="hover:text-danger"
                      onClick={() =>
                        set(
                          'socials',
                          f.socials.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <Trash aria-hidden />
                    </IconButton>
                  </div>
                ))}
              </Section>

              <Section
                title="Boutons"
                description="Bouclier vert : protégé contre les robots. Œil : visible sur la page."
                actions={
                  <Button
                    size="sm"
                    onClick={() =>
                      set('buttons', [
                        ...f.buttons,
                        {
                          key: nextKey(),
                          label: '',
                          url: '',
                          thumbnail: null,
                          visible: true,
                          protected: true,
                          utm: utmSchema.parse({}),
                          params: [],
                        },
                      ])
                    }
                  >
                    <Plus aria-hidden /> Ajouter un bouton
                  </Button>
                }
              >
                {f.buttons.length === 0 ? (
                  <p className="text-sm text-muted">Aucun bouton. Ajoutez vos liens principaux.</p>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={onButtonsDragEnd}
                  >
                    <SortableContext
                      items={f.buttons.map((b) => b.key)}
                      strategy={verticalListSortingStrategy}
                    >
                      <ul className="flex flex-col gap-2">
                        {f.buttons.map((b, i) => (
                          <ButtonEditor
                            key={b.key}
                            b={b}
                            onChange={(nb) =>
                              set(
                                'buttons',
                                f.buttons.map((x, j) => (j === i ? nb : x)),
                              )
                            }
                            onRemove={() =>
                              set(
                                'buttons',
                                f.buttons.filter((_, j) => j !== i),
                              )
                            }
                          />
                        ))}
                      </ul>
                    </SortableContext>
                  </DndContext>
                )}
              </Section>
            </>
          )}

          <Section title="Accès">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Mot de passe</p>
              {f.hasPassword && f.password === undefined ? (
                <div className="flex items-center gap-3">
                  <Badge tone="warning">Mot de passe défini</Badge>
                  <Button size="sm" onClick={() => set('password', '')}>
                    Changer
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setF((s) => ({ ...s, password: null, hasPassword: false }))}
                  >
                    Retirer
                  </Button>
                </div>
              ) : (
                <Input
                  type="password"
                  autoComplete="new-password"
                  aria-label="Mot de passe du lien"
                  placeholder="Aucun (laisser vide)"
                  value={f.password ?? ''}
                  onChange={(e) =>
                    set(
                      'password',
                      e.target.value === '' ? (f.hasPassword ? '' : undefined) : e.target.value,
                    )
                  }
                />
              )}
            </div>
            <Field label="Geo filter" htmlFor="geo">
              <Select
                id="geo"
                value={f.geoMode}
                onChange={(e) =>
                  set(
                    'geoMode',
                    e.target.value === 'allow'
                      ? 'allow'
                      : e.target.value === 'block'
                        ? 'block'
                        : 'off',
                  )
                }
              >
                <option value="off">Désactivé</option>
                <option value="allow">Autoriser uniquement ces pays</option>
                <option value="block">Bloquer ces pays</option>
              </Select>
            </Field>
            {f.geoMode !== 'off' && (
              <>
                <CountriesInput value={f.geoCountries} onChange={(v) => set('geoCountries', v)} />
                <Field
                  label="URL de secours"
                  htmlFor="geo-fallback"
                  hint="Visiteurs refusés redirigés ici (sinon page « indisponible »)."
                >
                  <Input
                    id="geo-fallback"
                    placeholder="https://exemple.com/…"
                    value={f.geoFallbackUrl}
                    onChange={(e) => set('geoFallbackUrl', e.target.value)}
                  />
                </Field>
              </>
            )}
          </Section>

          <Section
            title="Partage"
            description="Titre, description et image affichés dans les aperçus de liens (identiques pour tous)."
          >
            <Field label="Titre" htmlFor="meta-title">
              <Input
                id="meta-title"
                value={f.metaTitle}
                onChange={(e) => set('metaTitle', e.target.value)}
              />
            </Field>
            <Field label="Description" htmlFor="meta-desc">
              <Textarea
                id="meta-desc"
                rows={2}
                value={f.metaDescription}
                onChange={(e) => set('metaDescription', e.target.value)}
              />
            </Field>
            <Field label="Image" htmlFor="meta-image">
              <MediaInput
                id="meta-image"
                value={f.metaImage}
                onChange={(v) => set('metaImage', v)}
              />
            </Field>
          </Section>
          <div className="flex justify-end gap-2">{saveBar}</div>
        </div>
        {f.type === 'landing' && (
          <aside className="hidden xl:block">
            <div className="sticky top-8">
              <p className="mb-3 text-center text-[13px] font-medium text-muted">Aperçu</p>
              <Preview f={f} />
            </div>
          </aside>
        )}
      </div>
      {confirm.dialog}
    </>
  );
}
