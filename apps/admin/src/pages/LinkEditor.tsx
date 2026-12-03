import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from '@phosphor-icons/react';
import { type Landing, type Link } from '@my-links/shared';
import { api, errorMessage } from '../lib/api';
import { keys, linkUrl, useDomains } from '../lib/hooks';
import { Alert, Badge, Button, PageHeader, Spinner, useConfirm } from '../components/ui';

import { emptyForm, fromLink, toPayload, type Editor, type FormState } from './link-editor/form';
import { Preview } from './link-editor/Preview';
import {
  AccessSection,
  AppearanceSection,
  ButtonsSection,
  GeneralSection,
  ProfileSection,
  ProtectionSection,
  ShareSection,
  SocialsSection,
} from './link-editor/sections';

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
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  function load(next: FormState) {
    setF(next);
    setSavedSnapshot(JSON.stringify(toPayload(next)));
  }

  useEffect(() => {
    // A background refetch must not overwrite edits in progress.
    if (existing.data && !dirtyRef.current) load(fromLink(existing.data));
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

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const setLanding = <K extends keyof Landing>(k: K, v: Landing[K]) =>
    setF((s) => ({ ...s, landing: { ...s.landing, [k]: v } }));
  const setBg = <K extends keyof Landing['background']>(k: K, v: Landing['background'][K]) =>
    setF((s) => ({
      ...s,
      landing: { ...s.landing, background: { ...s.landing.background, [k]: v } },
    }));

  const ed: Editor = { f, setF, set, setLanding, setBg };
  const host = domains.data?.find((d) => d.id === f.domainId)?.hostname ?? '';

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
        {/* Read-only while saving: the response replaces the form, so nothing typed meanwhile
            may be lost. */}
        <fieldset disabled={saving} aria-busy={saving} className="flex min-w-0 flex-col gap-6">
          <GeneralSection ed={ed} />
          <ProtectionSection ed={ed} />
          {f.type === 'landing' && (
            <>
              <ProfileSection ed={ed} />
              <AppearanceSection ed={ed} />
              <SocialsSection ed={ed} />
              <ButtonsSection ed={ed} />
            </>
          )}
          <AccessSection ed={ed} />
          <ShareSection ed={ed} />
        </fieldset>
        <div className="flex justify-end gap-2 xl:col-start-1">{saveBar}</div>
        {f.type === 'landing' && (
          <aside className="hidden xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:block">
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
