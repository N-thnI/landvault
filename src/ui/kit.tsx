import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

const TONES = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:text-slate-400',
  quiet: 'text-slate-700 hover:bg-slate-100 disabled:text-slate-400',
  danger: 'text-rose-700 hover:bg-rose-50',
} as const;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONES; busy?: boolean; icon?: ReactNode };

export function Button({ tone = 'secondary', busy = false, icon, className = '', children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed ${TONES[tone]} ${className}`}
      disabled={disabled || busy}
      {...rest}
    >
      {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

const INPUT = 'w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400';

export function Field({ label, error, children, hint }: { label: string; error?: string | undefined; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-rose-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ value, onChange, invalid, placeholder, inputMode }: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  placeholder?: string;
  inputMode?: 'text' | 'tel' | 'decimal';
}) {
  return (
    <input
      className={`${INPUT} ${invalid ? 'border-rose-500' : 'border-slate-300'}`}
      value={value}
      placeholder={placeholder}
      inputMode={inputMode}
      aria-invalid={invalid || undefined}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Blank is 0 for required numbers: the engine leaves such rows out and flags them. */
export function NumberInput({ value, onChange, invalid, whole = false }: { value: number; onChange: (v: number) => void; invalid?: boolean; whole?: boolean }) {
  return (
    <input
      type="number"
      min={0}
      step={whole ? 1 : 'any'}
      className={`${INPUT} tabular-nums ${invalid ? 'border-rose-500' : 'border-slate-300'}`}
      value={value === 0 ? '' : value}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
    />
  );
}

export function Select<T extends string>({ value, onChange, options, required = true }: {
  value: T | undefined;
  onChange: (v: T) => void;
  options: Record<T, string>;
  required?: boolean;
}) {
  const missing = required && !value;
  return (
    <select
      className={`${INPUT} ${missing ? 'border-rose-500' : 'border-slate-300'}`}
      value={value ?? ''}
      aria-invalid={missing || undefined}
      onChange={(e) => onChange(e.target.value as T)}
    >
      <option value="" disabled={required}>
        Select…
      </option>
      {(Object.entries(options) as [T, string][]).map(([k, label]) => (
        <option key={k} value={k}>
          {label}
        </option>
      ))}
    </select>
  );
}

const NOTE = {
  info: 'border-sky-200 bg-sky-50 text-sky-950',
  warn: 'border-amber-300 bg-amber-50 text-amber-950',
  bad: 'border-rose-300 bg-rose-50 text-rose-950',
  good: 'border-emerald-300 bg-emerald-50 text-emerald-950',
} as const;

export function Note({ tone, children, role }: { tone: keyof typeof NOTE; children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div role={role} className={`rounded-lg border px-3 py-2 text-sm ${NOTE[tone]}`}>
      {children}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-5 py-10 text-center">
      <p className="text-sm font-medium text-slate-700">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-slate-500">{children}</p>
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Working">
      {['w-11/12', 'w-4/5', 'w-full', 'w-2/3', 'w-5/6'].map((w) => (
        <div key={w} className={`h-4 animate-pulse rounded bg-slate-200 ${w}`} />
      ))}
    </div>
  );
}

export function Panel({ title, children, className = '', aside }: { title: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section aria-label={title} className={`min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A dropdown that closes on Escape and on an outside click. */
export function Menu({ label, children, className = '', align = 'right' }: { label: ReactNode; children: ReactNode; className?: string; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary className={`cursor-pointer list-none rounded-lg [&::-webkit-details-marker]:hidden ${className}`}>{label}</summary>
      <div className={`absolute z-30 mt-2 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
        {children}
      </div>
    </details>
  );
}
