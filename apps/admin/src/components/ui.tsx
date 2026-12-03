import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Check, CircleNotch, Copy, Warning, X } from '@phosphor-icons/react';

export function cn(...parts: ClassValue[]): string {
  return twMerge(clsx(parts));
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const pressable =
  'transition-[transform,background-color,color,border-color] duration-150 ease-out active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50';

export function buttonClass(variant: Variant = 'secondary', size: 'sm' | 'md' = 'md') {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap',
    pressable,
    size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
    variant === 'primary' && 'bg-accent text-accent-fg hover:bg-accent-hover',
    variant === 'secondary' && 'border border-subtle bg-surface text-fg hover:bg-surface-2',
    variant === 'ghost' && 'text-muted hover:bg-surface-2 hover:text-fg',
    variant === 'danger' && 'bg-danger text-white hover:bg-danger-hover',
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonClass(variant, size), className)}
    >
      {loading && <CircleNotch className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cn(
        'inline-grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg',
        pressable,
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-subtle bg-surface', className)}>
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle px-5 py-4">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-balance">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-pretty text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-serif text-[34px] leading-[1.1] text-balance">{title}</h1>
        {description && <p className="mt-2 text-sm text-pretty text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------------- form fields ---------------- */

interface FieldState {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}
const FieldContext = createContext<FieldState | null>(null);

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  const auto = useId();
  const id = htmlFor ?? auto;
  const descId = `${id}-desc`;
  const text = error || hint;
  return (
    <FieldContext.Provider value={{ id, describedBy: text ? descId : undefined, invalid: !!error }}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
        {children}
        {text && (
          <p
            id={descId}
            className={cn('text-[12px] text-pretty', error ? 'text-danger' : 'text-muted')}
            role={error ? 'alert' : undefined}
          >
            {text}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

function useFieldProps(id: string | undefined) {
  const field = useContext(FieldContext);
  return {
    id: id ?? field?.id,
    'aria-describedby': field?.describedBy,
    'aria-invalid': field?.invalid || undefined,
  };
}

// 16px on touch screens so iOS does not zoom on focus; 14px with a fine pointer.
const control =
  'w-full min-w-0 rounded-lg border border-subtle bg-surface px-3 text-base text-fg placeholder:text-muted/70 transition-[border-color] duration-150 hover:border-strong focus-visible:border-accent aria-[invalid=true]:border-danger sm:text-sm';

export function Input({ className, id, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...useFieldProps(id)} {...rest} className={cn(control, 'h-10', className)} />;
}

export function Textarea({ className, id, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...useFieldProps(id)}
      {...rest}
      className={cn(control, 'min-h-20 py-2', className)}
    />
  );
}

export function Select({
  className,
  children,
  id,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...useFieldProps(id)} {...rest} className={cn(control, 'h-10 pr-8', className)}>
      {children}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-10 shrink-0 rounded-full transition-[background-color] duration-150 ease-out disabled:opacity-50',
        "before:absolute before:-inset-2 before:content-['']",
        checked ? 'bg-accent' : 'bg-track',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform duration-150 ease-out',
          checked && 'translate-x-4',
        )}
      />
    </button>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6">
      <label htmlFor={id} className="flex min-w-0 cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-[13px] text-pretty text-muted">{description}</span>}
      </label>
      <Toggle id={id} checked={checked} onChange={onChange} />
    </div>
  );
}

type Tone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning';

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] leading-5 font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-surface-2 text-muted',
        tone === 'accent' && 'bg-accent-soft text-accent-ink',
        tone === 'success' && 'bg-success-soft text-success-ink',
        tone === 'danger' && 'bg-danger-soft text-danger-ink',
        tone === 'warning' && 'bg-warning-soft text-warning-ink',
      )}
    >
      {children}
    </span>
  );
}

/* ---------------- dialogs ---------------- */

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
  role,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  role?: 'alertdialog';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={titleId}
      onClose={onClose}
      className={cn(
        'dialog m-auto w-[calc(100%-2rem)] overscroll-contain rounded-xl border border-subtle bg-surface p-0 text-fg shadow-[0_24px_48px_-12px_rgb(0_0_0/0.25)] backdrop:bg-black/40',
        wide ? 'max-w-2xl' : 'max-w-md',
      )}
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-subtle py-2 pr-2 pl-5">
            <h2 id={titleId} className="text-[15px] font-semibold text-balance">
              {title}
            </h2>
            <IconButton label="Fermer" onClick={onClose}>
              <X aria-hidden />
            </IconButton>
          </header>
          <div className="overflow-y-auto px-5 py-5">{children}</div>
          {footer && (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-subtle px-5 py-3">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
}

/** Destructive confirmation as an alert dialog; resolves true when confirmed. */
export function useConfirm() {
  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (ok: boolean) => void }) | null
  >(null);
  const ask = useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })),
    [],
  );
  const settle = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };
  const dialog = (
    <Modal
      open={pending !== null}
      role="alertdialog"
      title={pending?.title ?? ''}
      onClose={() => settle(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => settle(false)}>
            Annuler
          </Button>
          <Button variant="danger" onClick={() => settle(true)}>
            {pending?.confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-pretty text-muted">{pending?.message}</p>
    </Modal>
  );
  return { ask, dialog };
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <div className="grid size-11 place-items-center rounded-lg bg-surface-2 text-muted">
        {icon}
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-balance">{title}</p>
        <p className="max-w-sm text-sm text-pretty text-muted">{text}</p>
      </div>
      {action}
    </div>
  );
}

export function Alert({
  tone = 'warning',
  children,
}: {
  tone?: 'warning' | 'danger' | 'info';
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'rounded-lg px-4 py-3 text-sm text-pretty',
        tone === 'warning' && 'bg-warning-soft text-warning-ink',
        tone === 'danger' && 'bg-danger-soft text-danger-ink',
        tone === 'info' && 'bg-surface-2 text-fg',
      )}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-surface-2', className)} />;
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Card>
      <div aria-busy="true" aria-label="Chargement…" className="divide-y divide-[var(--border)]">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            <Skeleton className="size-10 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Spinner() {
  return (
    <div
      className="grid place-items-center py-16 text-muted"
      role="status"
      aria-label="Chargement…"
    >
      <CircleNotch size={24} className="animate-spin" aria-hidden />
    </div>
  );
}

/** Icon button that copies text and confirms (or reports a refused clipboard) for 1.5 s. */
export function CopyButton({ text, label = 'Copier' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('failed');
    }
    timer.current = setTimeout(() => setState('idle'), 1500);
  }
  const current = state === 'done' ? 'Copié' : state === 'failed' ? 'Copie impossible' : label;
  return (
    <IconButton label={current} onClick={copy}>
      {state === 'done' ? (
        <Check className="text-success" aria-hidden />
      ) : state === 'failed' ? (
        <Warning className="text-danger" aria-hidden />
      ) : (
        <Copy aria-hidden />
      )}
      <span className="sr-only" aria-live="polite">
        {state === 'idle' ? '' : current}
      </span>
    </IconButton>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Classes of the selected segment; defaults to a neutral raised surface. */
  activeClass?: string;
}

/**
 * Segmented choice built on native radio inputs: one tab stop, arrow keys move the
 * selection, and every option keeps an accessible name even when only its icon shows.
 */
export function SegmentedControl<T extends string>({
  legend,
  options,
  value,
  onChange,
  iconOnly = false,
  className,
  segmentClassName,
}: {
  legend: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  iconOnly?: boolean;
  className?: string;
  segmentClassName?: string;
}) {
  const name = useId();
  return (
    <fieldset className={cn('flex rounded-lg border border-subtle bg-surface-2 p-0.5', className)}>
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <label
            key={o.value}
            title={iconOnly ? o.label : undefined}
            className={cn(
              'flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,color] duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent)]',
              checked ? (o.activeClass ?? 'bg-surface text-fg') : 'text-muted hover:text-fg',
              segmentClassName,
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              className="sr-only"
              checked={checked}
              onChange={() => onChange(o.value)}
            />
            {o.icon}
            <span className={iconOnly ? 'sr-only' : undefined}>{o.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Load failure with a retry, shown instead of an empty state. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger-ink"
      role="alert"
    >
      <span>Impossible de charger {what}. Vérifiez votre connexion.</span>
      <Button size="sm" onClick={onRetry}>
        Réessayer
      </Button>
    </div>
  );
}
