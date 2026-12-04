export interface TurnstileResult {
  success: boolean;
  hostname?: string;
  /** `action` and `cData` given to the widget, echoed by Cloudflare. */
  action?: string;
  cdata?: string;
  errorCodes: string[];
}

export type TurnstileVerifier = (
  token: string,
  remoteIp: string | null,
) => Promise<TurnstileResult>;

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function cloudflareVerifier(secretKey: string): TurnstileVerifier {
  return async (token, remoteIp) => {
    const body = new URLSearchParams({ secret: secretKey, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    try {
      const res = await fetch(SITEVERIFY, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { success: false, errorCodes: [`http-${res.status}`] };
      const data = (await res.json()) as {
        success?: boolean;
        hostname?: string;
        action?: string;
        cdata?: string;
        'error-codes'?: string[];
      };
      return {
        success: data.success === true,
        hostname: data.hostname,
        action: data.action,
        cdata: data.cdata,
        errorCodes: data['error-codes'] ?? [],
      };
    } catch (err) {
      console.error('[turnstile] siteverify failed', err);
      return { success: false, errorCodes: ['network-error'] };
    }
  };
}
