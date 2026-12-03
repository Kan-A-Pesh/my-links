export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { 'content-type': 'application/json' };
  }
  const res = await fetch(`/api/v1${path}`, init);
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Erreur ${res.status}`;
    if (res.status === 401 && !path.startsWith('/auth/login')) {
      window.dispatchEvent(new Event('ml:unauthorized'));
    }
    throw new ApiError(res.status, message);
  }
  // Response shapes are defined by the server contract in @my-links/shared.
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
  upload: (file: File) => {
    const fd = new FormData();
    fd.set('file', file);
    return request<{ url: string; type: string }>('POST', '/uploads', fd);
  },
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Erreur inattendue';
}
