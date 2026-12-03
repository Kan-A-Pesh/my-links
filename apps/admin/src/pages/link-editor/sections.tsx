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
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Plus, ShieldCheck, ShieldSlash, Trash } from '@phosphor-icons/react';
import { BACKGROUND_TYPES, SOCIAL_LABELS, SOCIAL_NETWORKS, utmSchema } from '@my-links/shared';
import { useDomains, useGroups, useSystem } from '../../lib/hooks';
import { MediaInput } from '../../components/MediaInput';
import {
  Alert,
  Badge,
  Button,
  Field,
  IconButton,
  Input,
  Select,
  Switch,
  Textarea,
  SegmentedControl,
} from '../../components/ui';

import { nextKey, type Editor } from './form';
import { ColorInput, CountriesInput, ProtectToggle, Section } from './fields';
import { ButtonEditor } from './ButtonEditor';

export function GeneralSection({ ed }: { ed: Editor }) {
  const { f, set } = ed;
  const domains = useDomains();
  const groups = useGroups();
  return (
    <Section title="Général">
      <SegmentedControl
        legend="Type de lien"
        value={f.type}
        onChange={(t) => set('type', t)}
        segmentClassName="h-9 flex-1 text-sm"
        options={[
          { value: 'landing', label: 'Landing page' },
          { value: 'direct', label: 'Lien direct' },
        ]}
      />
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
        <Textarea id="note" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} />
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
  );
}

export function ProtectionSection({ ed }: { ed: Editor }) {
  const { f, setF, set } = ed;
  const system = useSystem();
  const protectedItems =
    f.buttons.filter((b) => b.protected).length + f.socials.filter((s) => s.protected).length;

  function setAllProtected(v: boolean) {
    setF((s) => ({
      ...s,
      buttons: s.buttons.map((b) => ({ ...b, protected: v })),
      socials: s.socials.map((x) => ({ ...x, protected: v })),
    }));
  }

  return (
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
  );
}

export function ProfileSection({ ed }: { ed: Editor }) {
  const { f, setLanding } = ed;
  return (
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
  );
}

export function AppearanceSection({ ed }: { ed: Editor }) {
  const { f, setLanding, setBg } = ed;
  return (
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
          label={f.landing.background.type === 'gradient' ? 'Couleur 1' : 'Couleur de fond'}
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
      {(f.landing.background.type === 'image' || f.landing.background.type === 'video') && (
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
              accept={f.landing.background.type === 'video' ? 'video/mp4,video/webm' : undefined}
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
  );
}

export function SocialsSection({ ed }: { ed: Editor }) {
  const { f, set } = ed;
  return (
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
              const network = SOCIAL_NETWORKS.find((n) => n === e.target.value) ?? 'website';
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
  );
}

export function ButtonsSection({ ed }: { ed: Editor }) {
  const { f, setF, set } = ed;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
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

  return (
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
  );
}

export function AccessSection({ ed }: { ed: Editor }) {
  const { f, setF, set } = ed;
  return (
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
              e.target.value === 'allow' ? 'allow' : e.target.value === 'block' ? 'block' : 'off',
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
  );
}

export function ShareSection({ ed }: { ed: Editor }) {
  const { f, set } = ed;
  return (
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
        <MediaInput id="meta-image" value={f.metaImage} onChange={(v) => set('metaImage', v)} />
      </Field>
    </Section>
  );
}
