import { html, raw } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { SOCIAL_LABELS, type Landing, type SocialNetwork } from '@my-links/shared';
import { SOCIAL_ICON_PATHS } from './icons';

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

export interface Meta {
  title: string;
  description: string;
  image: string | null;
  url: string;
}

export interface Protection {
  siteKey: string;
  linkId: number;
  mode: 'landing' | 'direct';
}

export interface RenderButton {
  /** Public: tracked redirect URL. Protected: null, revealed by the browser after verification. */
  href: string | null;
  ref: string;
  label: string;
  thumbnail: string | null;
}

export interface RenderSocial {
  href: string | null;
  ref: string;
  network: SocialNetwork;
}

const TURNSTILE_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=mlTsLoad&render=explicit';

export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
    'frame-src https://challenges.cloudflare.com',
    "style-src 'unsafe-inline'",
    "img-src 'self' https: data:",
    "media-src 'self' https:",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--text,#fff);background:#10132a;-webkit-font-smoothing:antialiased;font-synthesis:none;line-height:1.5}
a,button,input{touch-action:manipulation;-webkit-tap-highlight-color:transparent}
:focus-visible{outline:2px solid #fff;outline-offset:3px}
.bg{position:fixed;inset:0;z-index:-1;overflow:hidden}
.bg>img,.bg>video{width:100%;height:100%;object-fit:cover;transform:scale(1.08)}
.bg::after{content:"";position:absolute;inset:0;background:rgb(8 10 24 / .35)}
main{max-width:520px;margin:0 auto;padding:56px 20px max(40px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:16px}
.avatar{width:96px;height:96px;border-radius:50%;object-fit:cover;outline:1px solid rgb(255 255 255 / .1);outline-offset:-1px}
h1{font-size:22px;font-weight:650;margin:4px 0 0;display:flex;align-items:center;gap:6px;text-align:center;text-wrap:balance}
.badge{width:20px;height:20px;flex:none}
.bio{margin:0;text-align:center;opacity:.85;white-space:pre-line;font-size:15px;text-wrap:pretty}
.socials{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:4px 0}
.socials a{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:rgb(255 255 255 / .12);color:inherit;transition:background-color .15s ease-out}
.socials svg{width:20px;height:20px;fill:currentColor}
.buttons{width:100%;display:flex;flex-direction:column;gap:12px;margin-top:8px}
.btn{position:relative;display:flex;align-items:center;justify-content:center;min-height:56px;padding:10px 60px;border-radius:14px;background:var(--btn);color:var(--btn-text);text-decoration:none;font-weight:600;font-size:15px;text-align:center;text-wrap:balance;transition:transform .15s ease-out,opacity .2s ease-out}
.btn:active{transform:scale(.98)}
.btn img{position:absolute;left:8px;top:50%;transform:translateY(-50%);width:40px;height:40px;border-radius:8px;object-fit:cover;outline:1px solid rgb(255 255 255 / .1);outline-offset:-1px}
@media (hover:hover) and (pointer:fine){.btn:hover{opacity:.92}.socials a:hover{background:rgb(255 255 255 / .2)}}
.locked{cursor:progress;opacity:.7}
.locked .spin{position:absolute;right:18px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.socials a.locked{opacity:.45}
.status{font-size:13px;opacity:.8;text-align:center;min-height:1.5em;margin:0}
#ml-ts{display:flex;justify-content:center}
footer{margin-top:24px;font-size:12px;opacity:.5}
footer a{color:inherit}
.page{min-height:100dvh;display:grid;place-items:center;padding:20px}
.card{width:100%;max-width:400px;padding:32px 28px;border-radius:12px;background:#171b36;border:1px solid rgb(255 255 255 / .08);text-align:center;display:flex;flex-direction:column;gap:16px}
.card h1{justify-content:center}
.card p{margin:0;opacity:.8;text-wrap:pretty}
input[type=password]{width:100%;height:48px;padding:0 14px;border-radius:8px;border:1px solid rgb(255 255 255 / .16);background:rgb(0 0 0 / .2);color:#fff;font-size:16px}
button.primary{height:48px;padding:0 16px;border:0;border-radius:8px;background:#6d3fd1;color:#fff;font-weight:600;font-size:15px;cursor:pointer}
.err{color:#fca5a5;font-size:14px}
.warn{position:fixed;inset:0;z-index:10;margin:0;border:0;width:100%;height:100%;max-width:none;max-height:none;display:grid;place-items:center;padding:20px;color:#fff;background:rgb(8 10 24 / .85);backdrop-filter:blur(16px)}
.warn:not([open]){display:none}
.warn::backdrop{background:transparent}
.warn .row{display:flex;gap:10px}
.warn .row>*{flex:1}
.ghost{height:48px;padding:0 16px;border-radius:8px;border:1px solid rgb(255 255 255 / .2);background:transparent;color:#fff;font-weight:600;font-size:15px;cursor:pointer}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}.locked .spin{border-right-color:currentColor;opacity:.4}}
`;

const VERIFIED_BADGE = raw(
  '<svg class="badge" viewBox="0 0 24 24" aria-label="Compte vérifié" role="img"><path fill="#3b82f6" d="M12 1l2.6 2.2 3.4-.4.9 3.3 3 1.7-1.3 3.2 1.3 3.2-3 1.7-.9 3.3-3.4-.4L12 23l-2.6-2.2-3.4.4-.9-3.3-3-1.7L3.4 13 2.1 9.8l3-1.7.9-3.3 3.4.4z"/><path fill="#fff" d="M10.6 15.6l-3.2-3.2 1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z"/></svg>',
);

function socialIcon(network: SocialNetwork) {
  return raw(
    `<svg viewBox="0 0 24 24"${network === 'fansly' ? ' fill-rule="evenodd"' : ''} aria-hidden="true"><path d="${SOCIAL_ICON_PATHS[network]}"/></svg>`,
  );
}

function head(meta: Meta, extra: Html | string = '', noindex = false) {
  return html`<meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
    <title>${meta.title}</title>
    <meta name="description" content="${meta.description}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${meta.title}" />
    <meta property="og:description" content="${meta.description}" />
    <meta property="og:url" content="${meta.url}" />
    ${meta.image ? html`<meta property="og:image" content="${meta.image}" />` : ''}
    <meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}" />
    ${noindex ? html`<meta name="robots" content="noindex,nofollow" />` : ''}
    <style>
      ${raw(BASE_CSS)}
    </style>
    ${extra}`;
}

/** Inline script that runs Turnstile invisibly and swaps in the protected destinations. */
function protectionScript(p: Protection, nonce: string) {
  // JSON in a non-executable script tag; "<" escaped so the payload cannot close the tag.
  const cfg = JSON.stringify({ siteKey: p.siteKey, linkId: p.linkId, mode: p.mode }).replace(
    /</g,
    '\\u003c',
  );
  const js = `(function(){
var cfg=JSON.parse(document.getElementById('ml-cfg').textContent);
var st=document.getElementById('ml-status');
var done=false;
function say(t){if(st)st.textContent=t;}
function stopSpinners(){document.querySelectorAll('.locked .spin').forEach(function(s){s.remove();});}
function fail(){if(done)return;stopSpinners();say('La vérification n’a pas abouti. Rechargez la page pour réessayer.');}
function reveal(token){
  fetch('/_reveal',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({linkId:cfg.linkId,token:token})})
  .then(function(r){if(!r.ok)throw new Error(String(r.status));return r.json();})
  .then(function(d){
    done=true;
    if(cfg.mode==='direct'){location.replace(d.href);return;}
    (d.items||[]).forEach(function(it){
      var el=document.querySelector('[data-p="'+it.ref+'"]');
      if(!el)return;
      el.setAttribute('href',it.href);
      el.classList.remove('locked');
      el.removeAttribute('aria-disabled');
      var s=el.querySelector('.spin');if(s)s.remove();
    });
    say('');
    revealedAt=Date.now();
  })
  .catch(fail);
}
// Grants expire after 10 minutes: re-run the check before that, and when a tab that slept
// comes back, so a page left open keeps working links.
var widget=null,revealedAt=0,REFRESH=8*60*1000;
function refresh(){if(widget===null||!window.turnstile)return;done=false;window.turnstile.reset(widget);}
setInterval(function(){if(revealedAt&&Date.now()-revealedAt>REFRESH)refresh();},60000);
document.addEventListener('visibilitychange',function(){if(!document.hidden&&revealedAt&&Date.now()-revealedAt>REFRESH)refresh();});
window.mlTsLoad=function(){
  try{
    widget=window.turnstile.render('#ml-ts',{sitekey:cfg.siteKey,appearance:'interaction-only',action:cfg.mode,cData:String(cfg.linkId),callback:reveal,'error-callback':fail,'unsupported-callback':fail});
  }catch(e){fail();}
};
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest&&e.target.closest('a.locked');
  if(a){e.preventDefault();say('Vérification en cours…');}
});
setTimeout(function(){if(!done&&cfg.mode==='direct')say('Toujours en cours… si rien ne se passe, rechargez la page.');},8000);
setTimeout(fail,20000);
var ts=document.createElement('script');
ts.src=${JSON.stringify(TURNSTILE_SRC)};
ts.async=true;
ts.onerror=fail;
document.head.appendChild(ts);
})();`;
  return html`<script type="application/json" id="ml-cfg">
      ${raw(cfg)}
    </script>
    <script nonce="${nonce}">
      ${raw(js)};
    </script>`;
}

function background(l: Landing) {
  const b = l.background;
  const blur = b.blur > 0 ? `filter:blur(${b.blur}px)` : '';
  if (b.type === 'image' && b.media) {
    return html`<div class="bg" style="background:${b.color}">
      <img src="${b.media}" alt="" style="${blur}" />
    </div>`;
  }
  if (b.type === 'video' && b.media) {
    return html`<div class="bg" style="background:${b.color}">
      <video src="${b.media}" autoplay muted loop playsinline style="${blur}"></video>
    </div>`;
  }
  if (b.type === 'color') return html`<div class="bg" style="background:${b.color}"></div>`;
  return html`<div
    class="bg"
    style="background:linear-gradient(${b.angle}deg,${b.color},${b.color2})"
  ></div>`;
}

function sensitiveOverlay(nonce: string) {
  // Rendered open so the warning still covers the page without JavaScript; the script
  // re-opens it as a modal dialog, which makes the page behind it inert and traps focus.
  const js = `(function(){var w=document.getElementById('ml-warn');var k='ml18';
try{if(sessionStorage.getItem(k)==='1'){w.remove();return;}}catch(e){}
w.close();w.showModal();
w.addEventListener('cancel',function(e){e.preventDefault();});
document.getElementById('ml-warn-ok').addEventListener('click',function(){try{sessionStorage.setItem(k,'1');}catch(e){}w.close();w.remove();});
document.getElementById('ml-warn-no').addEventListener('click',function(){history.length>1?history.back():location.replace('about:blank');});})();`;
  return html`<dialog class="warn" id="ml-warn" open aria-labelledby="ml-warn-title">
      <div class="card">
        <h1 id="ml-warn-title">Contenu sensible</h1>
        <p>
          Cette page peut contenir du contenu réservé aux adultes. Vous devez avoir 18 ans ou plus
          pour continuer.
        </p>
        <div class="row">
          <button class="ghost" id="ml-warn-no" type="button">Quitter</button>
          <button class="primary" id="ml-warn-ok" type="button" autofocus>
            J’ai 18 ans ou plus
          </button>
        </div>
      </div>
    </dialog>
    <script nonce="${nonce}">
      ${raw(js)};
    </script>`;
}

export function landingPage(opts: {
  meta: Meta;
  landing: Landing;
  buttons: RenderButton[];
  socials: RenderSocial[];
  protection: Protection | null;
  nonce: string;
}): Html {
  const { landing: l, protection, nonce } = opts;
  // Locked items without a running protection (Turnstile not configured) stay locked:
  // say so instead of showing a spinner that never ends.
  const unavailable =
    !protection && [...opts.buttons, ...opts.socials].some((item) => item.href === null);
  const vars = `--btn:${l.buttonColor};--btn-text:${l.buttonTextColor};--text:${l.textColor}`;
  return html`<!doctype html>
    <html lang="fr">
      <head>
        ${head(opts.meta)}
      </head>
      <body style="${vars}">
        ${background(l)}
        <main>
          ${l.avatar ? html`<img class="avatar" src="${l.avatar}" alt="" />` : ''}
          ${l.name ? html`<h1>${l.name}${l.verified ? VERIFIED_BADGE : ''}</h1>` : ''}
          ${l.bio ? html`<p class="bio">${l.bio}</p>` : ''}
          ${
            opts.socials.length
              ? html`<nav class="socials" aria-label="Réseaux sociaux">
                  ${opts.socials.map((s) =>
                    s.href
                      ? html`<a
                          href="${s.href}"
                          rel="noopener"
                          aria-label="${SOCIAL_LABELS[s.network]}"
                          >${socialIcon(s.network)}</a
                        >`
                      : html`<a
                          class="locked"
                          data-p="${s.ref}"
                          aria-disabled="true"
                          aria-label="${SOCIAL_LABELS[s.network]}"
                          >${socialIcon(s.network)}</a
                        >`,
                  )}
                </nav>`
              : ''
          }
          <div class="buttons">
            ${opts.buttons.map((b) =>
              b.href
                ? html`<a class="btn" href="${b.href}" rel="noopener"
                    >${b.thumbnail ? html`<img src="${b.thumbnail}" alt="" />` : ''}${b.label}</a
                  >`
                : html`<a class="btn locked" data-p="${b.ref}" aria-disabled="true"
                    >${b.thumbnail ? html`<img src="${b.thumbnail}" alt="" />` : ''}${b.label}${
                      protection ? html`<span class="spin" aria-hidden="true"></span>` : ''
                    }</a
                  >`,
            )}
          </div>
          ${
            protection
              ? html`<div id="ml-ts"></div>
                  <p class="status" id="ml-status" aria-live="polite"></p>
                  <noscript
                    ><p class="status">
                      Activez JavaScript pour accéder à tous les liens.
                    </p></noscript
                  >`
              : unavailable
                ? html`<p class="status" role="status">
                    Certains liens sont momentanément indisponibles.
                  </p>`
                : ''
          }
          <footer>my-links</footer>
        </main>
        ${l.sensitiveWarning ? sensitiveOverlay(nonce) : ''}
        ${protection ? protectionScript(protection, nonce) : ''}
      </body>
    </html>`;
}

/** Interstitial for a protected direct link: verification, then redirect. */
export function verifyPage(opts: { meta: Meta; protection: Protection; nonce: string }): Html {
  return html`<!doctype html>
    <html lang="fr">
      <head>
        ${head(opts.meta, '', true)}
      </head>
      <body>
        <main class="page">
          <div class="card" role="status">
            <h1>Redirection…</h1>
            <div id="ml-ts"></div>
            <p class="status" id="ml-status" aria-live="polite">
              Vérification de votre navigateur…
            </p>
            <noscript><p>Vérification requise : activez JavaScript pour continuer.</p></noscript>
          </div>
        </main>
        ${protectionScript(opts.protection, opts.nonce)}
      </body>
    </html>`;
}

export function passwordPage(opts: { meta: Meta; error: string | null; action: string }): Html {
  return html`<!doctype html>
    <html lang="fr">
      <head>
        ${head(opts.meta, '', true)}
      </head>
      <body>
        <main class="page">
          <form class="card" method="post" action="${opts.action}">
            <h1>Lien protégé</h1>
            <p>Saisissez le mot de passe pour continuer.</p>
            <input
              type="password"
              name="password"
              autocomplete="current-password"
              required
              autofocus
              aria-label="Mot de passe"
            />
            ${opts.error ? html`<p class="err" role="alert">${opts.error}</p>` : ''}
            <button class="primary" type="submit">Continuer</button>
          </form>
        </main>
      </body>
    </html>`;
}

export function messagePage(title: string, text: string): Html {
  return html`<!doctype html>
    <html lang="fr">
      <head>
        ${head({ title, description: '', image: null, url: '' }, '', true)}
      </head>
      <body>
        <main class="page">
          <div class="card">
            <h1>${title}</h1>
            <p>${text}</p>
          </div>
        </main>
      </body>
    </html>`;
}
