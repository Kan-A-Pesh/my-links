import {
  Crown,
  DiscordLogo,
  EnvelopeSimple,
  FacebookLogo,
  Globe,
  InstagramLogo,
  ShieldCheck,
  SnapchatLogo,
  SpotifyLogo,
  TelegramLogo,
  ThreadsLogo,
  TiktokLogo,
  TwitchLogo,
  XLogo,
  YoutubeLogo,
  type Icon,
} from '@phosphor-icons/react';
import { SOCIAL_LABELS, type SocialNetwork } from '@my-links/shared';

import type { FormState } from './form';

const PREVIEW_ICONS: Record<SocialNetwork, Icon> = {
  instagram: InstagramLogo,
  tiktok: TiktokLogo,
  telegram: TelegramLogo,
  x: XLogo,
  youtube: YoutubeLogo,
  snapchat: SnapchatLogo,
  facebook: FacebookLogo,
  threads: ThreadsLogo,
  twitch: TwitchLogo,
  discord: DiscordLogo,
  onlyfans: Crown,
  fansly: Crown,
  spotify: SpotifyLogo,
  email: EnvelopeSimple,
  website: Globe,
};

function SocialPreviewIcon({ network }: { network: SocialNetwork }) {
  const Glyph = PREVIEW_ICONS[network];
  return (
    <span
      className="grid size-8 place-items-center rounded-full bg-white/15"
      title={SOCIAL_LABELS[network]}
    >
      <Glyph size={15} weight="fill" aria-label={SOCIAL_LABELS[network]} />
    </span>
  );
}

export function Preview({ f }: { f: FormState }) {
  const l = f.landing;
  const bg = l.background;
  const bgStyle =
    bg.type === 'gradient'
      ? { background: `linear-gradient(${bg.angle}deg, ${bg.color}, ${bg.color2})` }
      : { background: bg.color };
  return (
    <div
      className="relative mx-auto h-[600px] w-[300px] overflow-hidden rounded-[2rem] border-8 border-[var(--sidebar)]"
      style={{ color: l.textColor }}
    >
      <div className="absolute inset-0" style={bgStyle} />
      {(bg.type === 'image' || bg.type === 'video') &&
        bg.media &&
        (bg.type === 'image' ? (
          <img
            src={bg.media}
            alt=""
            className="absolute inset-0 size-full scale-110 object-cover"
            style={{ filter: `blur(${bg.blur}px)` }}
          />
        ) : (
          <video
            src={bg.media}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 size-full scale-110 object-cover"
            style={{ filter: `blur(${bg.blur}px)` }}
          />
        ))}
      <div className="absolute inset-0 bg-[rgba(5,8,25,0.35)]" />
      <div className="relative flex h-full flex-col items-center gap-3 overflow-y-auto px-4 py-8">
        {l.avatar ? (
          <img
            src={l.avatar}
            alt=""
            className="size-20 rounded-full border-2 border-white/80 object-cover"
          />
        ) : (
          <div className="size-20 rounded-full bg-white/20" />
        )}
        <p className="text-center text-[17px] font-bold">{l.name || 'Votre nom'}</p>
        {l.bio && <p className="text-center text-[13px] whitespace-pre-line opacity-90">{l.bio}</p>}
        {f.socials.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {f.socials.map((s) => (
              <SocialPreviewIcon key={s.key} network={s.network} />
            ))}
          </div>
        )}
        <div className="flex w-full flex-col gap-2.5">
          {f.buttons
            .filter((b) => b.visible)
            .map((b) => (
              <div
                key={b.key}
                className="relative flex min-h-12 items-center justify-center rounded-xl px-12 text-center text-[13px] font-semibold"
                style={{ background: l.buttonColor, color: l.buttonTextColor }}
              >
                {b.thumbnail && (
                  <img
                    src={b.thumbnail}
                    alt=""
                    className="absolute left-1.5 size-9 rounded-lg object-cover outline outline-1 -outline-offset-1 outline-white/10"
                  />
                )}
                {b.label || 'Bouton'}
                {b.protected && (
                  <ShieldCheck className="absolute right-3 opacity-80" aria-label="Protégé" />
                )}
              </div>
            ))}
        </div>
      </div>
      {l.sensitiveWarning && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white">
          18+
        </div>
      )}
    </div>
  );
}
