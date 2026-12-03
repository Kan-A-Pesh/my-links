import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  ChartBar,
  DotsSixVertical,
  FolderPlus,
  LinkSimple,
  Lock,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
} from '@phosphor-icons/react';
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
  ListSkeleton,
  LoadError,
  Modal,
  PageHeader,
  Toggle,
  CopyButton,
  buttonClass,
  cn,
  useConfirm,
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

function protectedCount(link: Link) {
  if (link.type === 'direct') return link.protected ? 1 : 0;
  return (
    link.buttons.filter((b) => b.protected).length + link.socials.filter((s) => s.protected).length
  );
}

function SortableLinkRow({
  link,
  onDelete,
  onError,
}: {
  link: Link;
  onDelete: (l: Link) => void;
  onError: (err: unknown) => void;
}) {
  const sortable = useSortable({ id: link.id });
  return <LinkRow link={link} sortable={sortable} onDelete={onDelete} onError={onError} />;
}

function LinkRow({
  link,
  sortable,
  onDelete,
  onError,
}: {
  link: Link;
  sortable?: ReturnType<typeof useSortable>;
  onDelete?: (l: Link) => void;
  onError?: (err: unknown) => void;
}) {
  const navigate = useNavigate();
  const toggle = useMutate(
    (enabled: boolean) => api.patch(`/links/${link.id}/enabled`, { enabled }),
    [keys.links],
  );
  const style = sortable
    ? { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }
    : undefined;
  const count = protectedCount(link);
  const name = link.title || `/${link.slug}`;

  return (
    <li
      ref={sortable?.setNodeRef}
      style={style}
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 bg-surface py-3 pr-2 pl-1 sm:flex-nowrap sm:pr-3',
        sortable?.isDragging && 'opacity-40',
        !sortable && 'rounded-lg border border-subtle shadow-[0_8px_24px_-8px_rgb(0_0_0/0.2)]',
      )}
    >
      <IconButton
        label={`Déplacer ${name}`}
        className="cursor-grab touch-none active:cursor-grabbing"
        {...sortable?.attributes}
        {...sortable?.listeners}
      >
        <DotsSixVertical aria-hidden />
      </IconButton>
      <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <RouterLink to={`/links/${link.id}`} className="truncate font-medium hover:text-accent">
            {name}
          </RouterLink>
          <Badge>{link.type === 'landing' ? 'Landing page' : 'Lien direct'}</Badge>
          {count > 0 ? (
            <Badge tone="success">
              <ShieldCheck size={12} aria-hidden />
              {link.type === 'landing' ? `${count} protégé${count > 1 ? 's' : ''}` : 'Protégé'}
            </Badge>
          ) : (
            <Badge>Public</Badge>
          )}
          {link.hasPassword && (
            <Badge tone="warning">
              <Lock size={12} aria-hidden /> Mot de passe
            </Badge>
          )}
          {link.geoMode !== 'off' && <Badge>Pays filtrés</Badge>}
        </div>
        <p className="mt-0.5 truncate font-mono text-[12px] text-muted" translate="no">
          {link.hostname}/{link.slug}
        </p>
        {link.note && <p className="mt-0.5 truncate text-[13px] text-muted">{link.note}</p>}
      </div>
      <div className="ml-11 flex items-center sm:ml-0">
        <div className="mr-2 grid h-10 place-items-center px-1">
          <Toggle
            checked={link.enabled}
            disabled={toggle.isPending}
            label={link.enabled ? `Désactiver ${name}` : `Activer ${name}`}
            onChange={(v) => toggle.mutate(v, { onError })}
          />
        </div>
        <CopyButton text={linkUrl(link)} label="Copier le lien" />
        <IconButton label="Statistiques" onClick={() => navigate(`/analytics?link=${link.id}`)}>
          <ChartBar aria-hidden />
        </IconButton>
        <IconButton label="Modifier" onClick={() => navigate(`/links/${link.id}`)}>
          <PencilSimple aria-hidden />
        </IconButton>
        {onDelete && (
          <IconButton
            label="Supprimer"
            className="hover:text-danger"
            onClick={() => onDelete(link)}
          >
            <Trash aria-hidden />
          </IconButton>
        )}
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
  onDelete,
  onError,
}: {
  id: string;
  title: string;
  ids: number[];
  byId: Map<number, Link>;
  actions?: ReactNode;
  onDelete: (l: Link) => void;
  onError: (err: unknown) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section className="flex flex-col gap-2">
      <header className="flex items-center justify-between gap-3 pl-1">
        <h2 className="text-sm font-semibold">
          {title} <span className="tabular font-normal text-muted">{ids.length}</span>
        </h2>
        {actions && <div className="flex items-center">{actions}</div>}
      </header>
      <Card className={cn('overflow-hidden', isOver && 'border-accent')}>
        <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
          <ul ref={setNodeRef} className="min-h-14 divide-y divide-[var(--border)]">
            {ids.map((lid) => {
              const l = byId.get(lid);
              return l ? (
                <SortableLinkRow key={lid} link={l} onDelete={onDelete} onError={onError} />
              ) : null;
            })}
            {ids.length === 0 && (
              <li className="px-4 py-4 text-center text-[13px] text-muted">
                Déposez des liens ici.
              </li>
            )}
          </ul>
        </SortableContext>
      </Card>
    </section>
  );
}

export function LinksPage() {
  const navigate = useNavigate();
  const links = useLinks();
  const groups = useGroups();
  const confirm = useConfirm();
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
      // Links are displayed per group, so positions only need to be ordered within a group,
      // and only rows whose group or position actually changed are sent.
      const items = Object.entries(c).flatMap(([key, ids]) => {
        const groupId = key === NONE ? null : Number(key.slice(1));
        return ids.flatMap((id, position) => {
          const before = byId.get(id);
          return before && before.groupId === groupId && before.position === position
            ? []
            : [{ id, groupId, position }];
        });
      });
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
  const deleteLink = useMutate((id: number) => api.del(`/links/${id}`), [keys.links]);

  const onError = (err: unknown) => setError(errorMessage(err));

  async function removeLink(link: Link) {
    const ok = await confirm.ask({
      title: 'Supprimer ce lien ?',
      message: `« ${link.title || link.slug} » et toutes ses statistiques seront supprimés définitivement.`,
      confirmLabel: 'Supprimer le lien',
    });
    if (ok) deleteLink.mutate(link.id, { onError });
  }

  async function removeGroup(g: Group) {
    const ok = await confirm.ask({
      title: 'Supprimer ce groupe ?',
      message: `Le groupe « ${g.name} » sera supprimé. Ses liens sont conservés, sans groupe.`,
      confirmLabel: 'Supprimer le groupe',
    });
    if (ok) deleteGroup.mutate(g.id, { onError });
  }

  const find = (id: string | number): string | undefined =>
    typeof id === 'string' && id in containers
      ? id
      : Object.keys(containers).find((k) => containers[k]?.includes(Number(id)));

  // Server-confirmed order: restored when a drag is canceled, dropped nowhere or fails to save.
  const savedContainers = () =>
    links.data && groups.data ? buildContainers(links.data, groups.data) : containers;

  function restore() {
    setActiveId(null);
    setContainers(savedContainers());
  }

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
    const { active, over } = e;
    if (!over) {
      restore();
      return;
    }
    setActiveId(null);
    const c = find(active.id);
    const overC = find(over.id);
    let next = containers;
    if (c && c === overC) {
      const list = containers[c] ?? [];
      const oldIndex = list.indexOf(Number(active.id));
      const newIndex = list.indexOf(Number(over.id));
      if (oldIndex !== newIndex && newIndex >= 0) {
        next = { ...containers, [c]: arrayMove(list, oldIndex, newIndex) };
      }
    }
    setContainers(next);
    // Only the groups whose content changed are sent, so a drag stays small however many
    // links exist.
    const saved = savedContainers();
    const changed: Containers = Object.fromEntries(
      Object.entries(next).filter(([key, ids]) => (saved[key] ?? []).join() !== ids.join()),
    );
    if (Object.keys(changed).length === 0) return;
    reorder.mutate(changed, {
      onError: (err) => {
        restore();
        onError(err);
      },
    });
  }

  const activeLink = activeId !== null ? byId.get(activeId) : undefined;
  const groupList = groups.data ?? [];
  const total = links.data?.length ?? 0;

  function swapGroup(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= groupList.length) return;
    moveGroup.mutate(
      arrayMove(
        groupList.map((g) => g.id),
        index,
        j,
      ),
      { onError },
    );
  }

  return (
    <>
      <PageHeader
        title="Liens"
        description="Glissez-déposez les liens pour les ranger dans des groupes."
        actions={
          <>
            <Button onClick={() => setGroupModal({ id: null, name: '' })}>
              <FolderPlus aria-hidden /> Nouveau groupe
            </Button>
            <RouterLink to="/links/new" className={buttonClass('primary')}>
              <Plus aria-hidden /> Nouveau lien
            </RouterLink>
          </>
        }
      />
      {error && (
        <div className="mb-6">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {links.isError || groups.isError ? (
        <LoadError
          what="les liens"
          onRetry={() => {
            void links.refetch();
            void groups.refetch();
          }}
        />
      ) : links.isPending || groups.isPending ? (
        <ListSkeleton rows={4} />
      ) : total === 0 ? (
        <Card>
          <EmptyState
            icon={<LinkSimple size={20} aria-hidden />}
            title="Aucun lien pour l’instant"
            text="Créez une landing page « link in bio » ou un lien direct sur l’un de vos domaines."
            action={
              <RouterLink to="/links/new" className={buttonClass('primary')}>
                <Plus aria-hidden /> Créer un lien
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
          onDragCancel={restore}
        >
          <div className="flex flex-col gap-8">
            {groupList.map((g, i) => (
              <GroupSection
                key={g.id}
                id={containerKey(g.id)}
                title={g.name}
                ids={containers[containerKey(g.id)] ?? []}
                byId={byId}
                onDelete={removeLink}
                onError={onError}
                actions={
                  <>
                    <IconButton
                      label="Monter le groupe"
                      disabled={i === 0}
                      onClick={() => swapGroup(i, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </IconButton>
                    <IconButton
                      label="Descendre le groupe"
                      disabled={i === groupList.length - 1}
                      onClick={() => swapGroup(i, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </IconButton>
                    <IconButton
                      label="Statistiques du groupe"
                      onClick={() => navigate(`/analytics?group=${g.id}`)}
                    >
                      <ChartBar aria-hidden />
                    </IconButton>
                    <IconButton
                      label="Renommer le groupe"
                      onClick={() => setGroupModal({ id: g.id, name: g.name })}
                    >
                      <PencilSimple aria-hidden />
                    </IconButton>
                    <IconButton
                      label="Supprimer le groupe"
                      className="hover:text-danger"
                      onClick={() => removeGroup(g)}
                    >
                      <Trash aria-hidden />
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
              onDelete={removeLink}
              onError={onError}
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
              type="submit"
              form="group-form"
              variant="primary"
              loading={saveGroup.isPending}
              disabled={!groupModal?.name.trim()}
            >
              {groupModal?.id ? 'Renommer' : 'Créer le groupe'}
            </Button>
          </>
        }
      >
        <form
          id="group-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (groupModal)
              saveGroup.mutate(groupModal, { onSuccess: () => setGroupModal(null), onError });
          }}
        >
          <Field label="Nom du groupe" htmlFor="group-name">
            <Input
              id="group-name"
              name="group-name"
              autoComplete="off"
              placeholder="Promotions…"
              value={groupModal?.name ?? ''}
              onChange={(e) => setGroupModal((g) => (g ? { ...g, name: e.target.value } : g))}
            />
          </Field>
        </form>
      </Modal>
      {confirm.dialog}
    </>
  );
}
