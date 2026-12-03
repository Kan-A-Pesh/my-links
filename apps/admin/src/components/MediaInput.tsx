import { useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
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
        <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-subtle bg-surface-2">
          {value && !isVideo ? (
            <img src={value} alt="" className="size-full object-cover" />
          ) : (
            <ImageUp className="size-4 text-muted" aria-hidden />
          )}
        </div>
        <Input
          id={id}
          placeholder="https://… ou téléversez un fichier"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value.trim() || null)}
        />
        <input
          ref={file}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        <Button size="sm" loading={busy} onClick={() => file.current?.click()}>
          Téléverser
        </Button>
        {value && (
          <IconButton label="Retirer" onClick={() => onChange(null)}>
            <Trash2 className="size-4" />
          </IconButton>
        )}
      </div>
      {error && (
        <p className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
