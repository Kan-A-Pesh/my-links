import { useRef, useState } from 'react';
import { ImageSquare, Trash, UploadSimple } from '@phosphor-icons/react';
import { api, errorMessage } from '../lib/api';
import { Button, IconButton, Input } from './ui';

export function MediaInput({
  id,
  value,
  onChange,
  accept = 'image/png,image/jpeg,image/webp,image/gif',
}: {
  id?: string;
  value: string | null;
  onChange: (v: string | null) => void;
  accept?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isVideo = !!value && /\.(mp4|webm)$/i.test(value);

  async function upload(f: File) {
    setBusy(true);
    setError(null);
    try {
      onChange((await api.upload(f)).url);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 text-muted">
          {value && !isVideo ? (
            <img
              src={value}
              alt=""
              width={40}
              height={40}
              className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            />
          ) : (
            <ImageSquare aria-hidden />
          )}
        </div>
        <Input
          id={id}
          type="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://exemple.com/image.jpg…"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value.trim() || null)}
        />
        <input
          ref={file}
          type="file"
          accept={accept}
          className="hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        <Button
          loading={busy}
          onClick={() => file.current?.click()}
          aria-label="Téléverser un fichier"
        >
          {!busy && <UploadSimple aria-hidden />}
          <span className="hidden sm:inline">Téléverser</span>
        </Button>
        {value && (
          <IconButton label="Retirer le média" onClick={() => onChange(null)}>
            <Trash aria-hidden />
          </IconButton>
        )}
      </div>
      {error && (
        <p className="text-[12px] text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
