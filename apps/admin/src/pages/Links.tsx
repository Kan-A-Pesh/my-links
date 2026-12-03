import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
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
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  FolderPlus,
  GripVertical,
  Link2,
  Lock,
  Pencil,
  Plus,
  Shield,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import type { Group, Link } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, linkUrl, useGroups, useLinks, useMutate } from '../lib/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Spinner,
  cx,
} from '../components/ui';

const NONE = 'none';
type Containers = Record<string, number[]>;

function containerKey(groupId: number | null) {
  return groupId === null ? NONE : `g${groupId}`;
}

function buildContainers(links: Link[], groups: Group[]): Containers {
  const c: Containers = { [NONE]: [] };
  for (const g of groups) c[containerKey(g.id)] = [];
  for (const l of [...links].sort((a, b) => a.position - b.position)) {
    (c[containerKey(l.groupId)] ?? (c[NONE] ??= [])).push(l.id);
  }
  return c;
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? 'Copié' : 'Copier le lien'}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
    </IconButton>
  );
}

function SortableLinkRow({ link }: { link: Link }) {
  const sortable = useSortable({ id: link.id });
  return <LinkRow link={link} sortable={sortable} />;
}

function LinkRow({ link, sortable }: { link: Link; sortable?: ReturnType<typeof useSortable> }) {
  const navigate = useNavigate();
  const overlay = !sortable;
  const toggle = useMutate(
    (enabled: boolean) => api.patch(`/links/${link.id}/enabled`, { enabled }),
    [keys.links],
  );
  const remove = useMutate(() => api.del(`/links/${link.id}`), [keys.links]);
  const style = sortable
    ? { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }
    : undefined;
  const protectedCount =
    link.type === 'direct'
      ? link.protected
        ? 1
        : 0
      : link.buttons.filter((b) => b.protected).length +
        link.socials.filter((s) => s.protected).length;

  return (
    <li
      ref={sortable?.setNodeRef}
      style={style}
      className={cx(
        'flex items-center gap-3 border-t border-subtle bg-surface px-3 py-3 first:border-t-0 sm:px-4',
        sortable?.isDragging && 'opacity-40',
        overlay && 'rounded-xl border shadow-xl',
      )}
    >
      <button
        type="button"
        aria-label={`Déplacer ${link.title || link.slug}`}
        className="grid size-8 shrink-0 cursor-grab place-items-center rounded-lg text-muted hover:bg-surface-2 active:cursor-grabbing"
        {...sortable?.attributes}
        {...sortable?.listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <RouterLink to={`/links/${link.id}`} className="truncate font-medium hover:text-accent">
            {link.title || `/${link.slug}`}
          </RouterLink>
          <Badge tone={link.type === 'landing' ? 'accent' : 'neutral'}>
            {link.type === 'landing' ? 'Landing page' : 'Lien direct'}
          </Badge>
          {protectedCount > 0 ? (
            <Badge tone="success">
              <Shield className="size-3" aria-hidden /> Protégé
              {link.type === 'landing' ? ` · ${protectedCount}` : ''}
            </Badge>
          ) : (
            <Badge>
              <ShieldOff className="size-3" aria-hidden /> Public
            </Badge>
          )}
          {link.hasPassword && (
            <Badge tone="warning">
              <Lock className="size-3" aria-hidden /> Mot de passe
            </Badge>
          )}
          {link.geoMode !== 'off' && <Badge>Geo</Badge>}
        </div>
        <p className="mt-0.5 truncate text-[13px] text-muted">
          {link.hostname}/{link.slug}
          {link.note && <span className="ml-2 italic">— {link.note}</span>}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={link.enabled}
        aria-label={link.enabled ? 'Désactiver le lien' : 'Activer le lien'}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate(!link.enabled)}
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150',
          link.enabled ? 'bg-accent' : 'bg-surface-2 ring-1 ring-inset ring-[var(--border)]',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150',
            link.enabled && 'translate-x-5',
          )}
        />
      </button>
      <div className="hidden items-center sm:flex">
        <CopyButton text={linkUrl(link)} />
        <IconButton label="Statistiques" onClick={() => navigate(`/analytics?link=${link.id}`)}>
          <BarChart3 className="size-4" />
        </IconButton>
        <IconButton label="Modifier" onClick={() => navigate(`/links/${link.id}`)}>
          <Pencil className="size-4" />
        </IconButton>
        <IconButton
          label="Supprimer"
          className="hover:text-danger"
          onClick={() => {
            if (confirm(`Supprimer « ${link.title || link.slug} » et ses statistiques ?`))
              remove.mutate(undefined);
          }}
        >
          <Trash2 className="size-4" />
        </IconButton>
      </div>
    </li>
  );
}

function GroupSection({
  id,
  title,
  ids,
  byId,
  actions,
}: {
  id: string;
  title: string;
  ids: number[];
  byId: Map<number, Link>;
  actions?: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <Card
      className={cx(
        'overflow-hidden transition-shadow duration-150',
        isOver && 'ring-2 ring-accent/40',
      )}
    >
      <header className="flex items-center justify-between gap-3 border-b border-subtle bg-surface-2/60 px-4 py-2.5">
        <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">
          {title} <span className="tabular ml-1 font-normal">({ids.length})</span>
        </h2>
        {actions && <div className="flex items-center">{actions}</div>}
      </header>
      <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="min-h-12">
          {ids.map((lid) => {
            const l = byId.get(lid);
            return l ? <SortableLinkRow key={lid} link={l} /> : null;
          })}
          {ids.length === 0 && (
            <li className="px-4 py-4 text-center text-[13px] text-muted">Glissez des liens ici</li>
          )}
        </ul>
      </SortableContext>
    </Card>
  );
}

export function LinksPage() {
  const navigate = useNavigate();
  const links = useLinks();
  const groups = useGroups();
  const [containers, setContainers] = useState<Containers>({});
  const [activeId, setActiveId] = useState<number | null>(null);
  const [groupModal, setGroupModal] = useState<{ id: number | null; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (links.data && groups.data) setContainers(buildContainers(links.data, groups.data));
  }, [links.data, groups.data]);

  const byId = useMemo(() => new Map((links.data ?? []).map((l) => [l.id, l])), [links.data]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const reorder = useMutate(
    (c: Containers) => {
      const items = Object.entries(c).flatMap(([key, ids], gi) =>
        ids.map((id, i) => ({
          id,
          groupId: key === NONE ? null : Number(key.slice(1)),
          position: gi * 10_000 + i,
        })),
      );
      return api.post('/links/reorder', { items });
    },
    [keys.links],
  );
  const saveGroup = useMutate(
    (g: { id: number | null; name: string }) =>
      g.id ? api.patch(`/groups/${g.id}`, { name: g.name }) : api.post('/groups', { name: g.name }),
    [keys.groups],
  );
  const deleteGroup = useMutate(
    (id: number) => api.del(`/groups/${id}`),
    [keys.groups, keys.links],
  );
  const moveGroup = useMutate(
    (ids: number[]) => api.post('/groups/reorder', { ids }),
    [keys.groups],
  );

  const find = (id: string | number): string | undefined =>
    typeof id === 'string' && id in containers
      ? id
      : Object.keys(containers).find((k) => containers[k]?.includes(Number(id)));

  function onDragStart(e: DragStartEvent) {
    setActiveId(Number(e.active.id));
  }

  function onDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over) return;
    const from = find(active.id);
    const to = find(over.id);
    if (!from || !to || from === to) return;
    setContainers((prev) => {
      const src = (prev[from] ?? []).filter((x) => x !== Number(active.id));
      const dst = [...(prev[to] ?? [])];
      const overIndex = dst.indexOf(Number(over.id));
      dst.splice(overIndex >= 0 ? overIndex : dst.length, 0, Number(active.id));
      return { ...prev, [from]: src, [to]: dst };
    });
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const c = find(active.id);
    const overC = find(over.id);
    let next = containers;
    if (c && c === overC) {
      const list = containers[c] ?? [];
      const oldIndex = list.indexOf(Number(active.id));
      const newIndex = list.indexOf(Number(over.id));
      if (oldIndex !== newIndex && newIndex >= 0)
        next = { ...containers, [c]: arrayMove(list, oldIndex, newIndex) };
    }
    setContainers(next);
    // Group order drives the position offset so the flat order stays stable.
    const ordered: Containers = { [NONE]: next[NONE] ?? [] };
    for (const g of groups.data ?? []) ordered[containerKey(g.id)] = next[containerKey(g.id)] ?? [];
    reorder.mutate(ordered, { onError: (err) => setError(errorMessage(err)) });
  }

  const activeLink = activeId !== null ? byId.get(activeId) : undefined;
  if (links.isPending || groups.isPending) return <Spinner />;
  const groupList = groups.data ?? [];
  const total = links.data?.length ?? 0;

  function swapGroup(index: number, dir: -1 | 1) {
    const ids = groupList.map((g) => g.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    moveGroup.mutate(arrayMove(ids, index, j));
  }

  return (
    <>
      <PageHeader
        title="Liens"
        description="Glissez-déposez pour ranger vos liens dans des groupes."
        actions={
          <>
            <Button onClick={() => setGroupModal({ id: null, name: '' })}>
              <FolderPlus className="size-4" /> Nouveau groupe
            </Button>
            <RouterLink
              to="/links/new"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
            >
              <Plus className="size-4" /> Nouveau lien
            </RouterLink>
          </>
        }
      />
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {total === 0 ? (
        <Card>
          <EmptyState
            icon={<Link2 className="size-5" />}
            title="Aucun lien pour l’instant"
            text="Créez une landing page « link in bio » ou un lien direct sur l’un de vos domaines."
            action={
              <RouterLink
                to="/links/new"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
              >
                <Plus className="size-4" /> Créer un lien
              </RouterLink>
            }
          />
        </Card>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div className="flex flex-col gap-5">
            {groupList.map((g, i) => (
              <GroupSection
                key={g.id}
                id={containerKey(g.id)}
                title={g.name}
                ids={containers[containerKey(g.id)] ?? []}
                byId={byId}
                actions={
                  <>
                    <IconButton
                      label="Monter le groupe"
                      disabled={i === 0}
                      onClick={() => swapGroup(i, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Descendre le groupe"
                      disabled={i === groupList.length - 1}
                      onClick={() => swapGroup(i, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Statistiques du groupe"
                      onClick={() => navigate(`/analytics?group=${g.id}`)}
                    >
                      <BarChart3 className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Renommer"
                      onClick={() => setGroupModal({ id: g.id, name: g.name })}
                    >
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Supprimer le groupe"
                      className="hover:text-danger"
                      onClick={() => {
                        if (
                          confirm(
                            `Supprimer le groupe « ${g.name} » ? Ses liens seront conservés sans groupe.`,
                          )
                        )
                          deleteGroup.mutate(g.id);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </>
                }
              />
            ))}
            <GroupSection
              id={NONE}
              title={groupList.length ? 'Sans groupe' : 'Tous les liens'}
              ids={containers[NONE] ?? []}
              byId={byId}
            />
          </div>
          <DragOverlay>
            {activeLink ? (
              <ul>
                <LinkRow link={activeLink} />
              </ul>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
      <Modal
        open={groupModal !== null}
        title={groupModal?.id ? 'Renommer le groupe' : 'Nouveau groupe'}
        onClose={() => setGroupModal(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setGroupModal(null)}>
              Annuler
            </Button>
            <Button
              variant="primary"
              loading={saveGroup.isPending}
              disabled={!groupModal?.name.trim()}
              onClick={() =>
                groupModal &&
                saveGroup.mutate(groupModal, {
                  onSuccess: () => setGroupModal(null),
                  onError: (err) => setError(errorMessage(err)),
                })
              }
            >
              Enregistrer
            </Button>
          </>
        }
      >
        <Field label="Nom du groupe" htmlFor="group-name">
          <Input
            id="group-name"
            autoFocus
            value={groupModal?.name ?? ''}
            onChange={(e) => setGroupModal((g) => (g ? { ...g, name: e.target.value } : g))}
          />
        </Field>
      </Modal>
    </>
  );
}
