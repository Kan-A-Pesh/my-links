import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppEnv, Deps } from '../context';
import { randomToken } from '../lib/crypto';
import { httpError } from '../lib/errors';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const UPLOAD_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

/** Detects the real file type from its first bytes; SVG and anything else are refused. */
export function sniffType(buf: Uint8Array): string | null {
  const at = (i: number) => buf[i] ?? -1;
  const ascii = (start: number, len: number) =>
    String.fromCharCode(...buf.subarray(start, start + len));
  if (at(0) === 0x89 && ascii(1, 3) === 'PNG') return 'png';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpg';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(4, 4) === 'ftyp') return 'mp4';
  if (at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3) return 'webm';
  return null;
}

export function uploadRoutes(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.post(
    '/',
    bodyLimit({
      maxSize: MAX_UPLOAD_BYTES + 1024 * 1024,
      onError: () => {
        throw httpError(413, 'Fichier trop volumineux (50 Mo max)');
      },
    }),
    async (c) => {
      const form = await c.req.formData().catch(() => null);
      const file = form?.get('file');
      if (!(file instanceof File)) throw httpError(400, 'Champ « file » manquant');
      if (file.size > MAX_UPLOAD_BYTES) throw httpError(413, 'Fichier trop volumineux (50 Mo max)');
      const buf = new Uint8Array(await file.arrayBuffer());
      const ext = sniffType(buf);
      if (!ext) throw httpError(415, 'Format non pris en charge (PNG, JPEG, GIF, WebP, MP4, WebM)');
      await mkdir(deps.config.uploadsDir, { recursive: true });
      const name = `${randomToken(16)}.${ext}`;
      await writeFile(join(deps.config.uploadsDir, name), buf);
      return c.json({ url: `/_u/${name}`, type: UPLOAD_TYPES[ext] }, 201);
    },
  );
  return app;
}
