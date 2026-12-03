import maxmind, { type CountryResponse, type Reader } from 'maxmind';
import { existsSync } from 'node:fs';

export type GeoLookup = (ip: string | null) => string | null;

export async function openGeo(
  file: string | null,
): Promise<{ lookup: GeoLookup; loaded: boolean }> {
  if (!file || !existsSync(file)) {
    if (file) console.warn(`[geo] base pays introuvable : ${file}`);
    return { lookup: () => null, loaded: false };
  }
  const reader: Reader<CountryResponse> = await maxmind.open<CountryResponse>(file);
  return {
    loaded: true,
    lookup: (ip) => {
      if (!ip || !maxmind.validate(ip)) return null;
      try {
        return reader.get(ip)?.country?.iso_code ?? null;
      } catch {
        return null;
      }
    },
  };
}
