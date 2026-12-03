import type { Dispatch, SetStateAction } from 'react';
import {
  landingSchema,
  type GeoMode,
  type Landing,
  type Link,
  type LinkType,
  type SocialNetwork,
  type Utm,
} from '@my-links/shared';

let seq = 0;
export const nextKey = () => `k${++seq}`;

export interface ButtonForm {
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

export interface SocialForm {
  key: string;
  id?: number;
  network: SocialNetwork;
  url: string;
  protected: boolean;
}

export interface FormState {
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

export function emptyForm(): FormState {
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

export function fromLink(l: Link): FormState {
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

export function toPayload(f: FormState) {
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

/** Shared editing handles passed from the page (which owns the form state) to its sections. */
export interface Editor {
  f: FormState;
  setF: Dispatch<SetStateAction<FormState>>;
  set: <K extends keyof FormState>(k: K, v: FormState[K]) => void;
  setLanding: <K extends keyof Landing>(k: K, v: Landing[K]) => void;
  setBg: <K extends keyof Landing['background']>(k: K, v: Landing['background'][K]) => void;
}
