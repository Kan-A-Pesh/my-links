import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApiKey,
  Branding,
  Domain,
  Group,
  Link,
  Me,
  StatsReport,
  StatsSummary,
  SystemStatus,
  User,
} from '@my-links/shared';
import { api } from './api';

export const keys = {
  me: ['me'] as const,
  links: ['links'] as const,
  groups: ['groups'] as const,
  domains: ['domains'] as const,
  users: ['users'] as const,
  apiKeys: ['api-keys'] as const,
  system: ['system'] as const,
  branding: ['branding'] as const,
};

export const useMe = () =>
  useQuery({
    queryKey: keys.me,
    queryFn: () => api.get<Me>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
export const useBranding = () =>
  useQuery({
    queryKey: keys.branding,
    queryFn: () => api.get<Branding>('/auth/branding'),
    staleTime: 300_000,
  });

/** Name of the interface, chosen by the admins. Empty while loading. */
export function useBrandName(): string {
  return useBranding().data?.name ?? '';
}
export const useLinks = () =>
  useQuery({ queryKey: keys.links, queryFn: () => api.get<Link[]>('/links') });
export const useGroups = () =>
  useQuery({ queryKey: keys.groups, queryFn: () => api.get<Group[]>('/groups') });
export const useDomains = () =>
  useQuery({ queryKey: keys.domains, queryFn: () => api.get<Domain[]>('/domains') });
export const useUsers = () =>
  useQuery({ queryKey: keys.users, queryFn: () => api.get<User[]>('/users') });
export const useApiKeys = () =>
  useQuery({ queryKey: keys.apiKeys, queryFn: () => api.get<ApiKey[]>('/api-keys') });
export const useSystem = () =>
  useQuery({
    queryKey: keys.system,
    queryFn: () => api.get<SystemStatus>('/system'),
    staleTime: 300_000,
  });

export function useSummary(hideBots: boolean) {
  return useQuery({
    queryKey: ['stats-summary', hideBots],
    queryFn: () => api.get<StatsSummary>(`/stats/summary?hideBots=${hideBots ? 1 : 0}`),
  });
}

export interface StatsParams {
  from: string;
  to: string;
  linkId?: number;
  groupId?: number;
  hideBots: boolean;
}

export function useStats(p: StatsParams) {
  const qs = new URLSearchParams({ from: p.from, to: p.to, hideBots: p.hideBots ? '1' : '0' });
  if (p.linkId) qs.set('linkId', String(p.linkId));
  if (p.groupId) qs.set('groupId', String(p.groupId));
  return useQuery({
    queryKey: ['stats', qs.toString()],
    queryFn: () => api.get<StatsReport>(`/stats?${qs}`),
  });
}

/** Mutation that refreshes the given query keys on success. */
export function useMutate<TVars, TRes>(
  fn: (v: TVars) => Promise<TRes>,
  invalidate: readonly (readonly string[])[],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function rangeFromDays(days: number): { from: string; to: string } {
  const to = new Date();
  const from = new Date(Date.now() - (days - 1) * 86_400_000);
  return { from: isoDay(from), to: isoDay(to) };
}

export function linkUrl(l: Pick<Link, 'hostname' | 'slug'>): string {
  return `https://${l.hostname}/${l.slug}`;
}
