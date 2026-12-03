import { HTTPException } from 'hono/http-exception';
import type { ZodType } from 'zod';
import type { Context } from 'hono';

export function httpError(
  status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 503,
  message: string,
): HTTPException {
  return new HTTPException(status, { message, res: Response.json({ error: message }, { status }) });
}

export async function parseJson<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw httpError(400, 'Corps JSON invalide');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') ?? '';
    throw new HTTPException(400, {
      res: Response.json(
        {
          error: issue ? `${path ? `${path} : ` : ''}${issue.message}` : 'Données invalides',
          issues: parsed.error.issues,
        },
        { status: 400 },
      ),
    });
  }
  return parsed.data;
}

export function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw httpError(404, 'Introuvable');
  return id;
}
