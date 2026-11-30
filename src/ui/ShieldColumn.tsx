import { useEffect, useRef, useState } from 'react';
import { CircleAlert, Info, Send, TriangleAlert } from 'lucide-react';
import type { ChecklistItem, Entity, EntityType, VaultState } from '../engine/contract';
import { useLock, useStore } from '../state/store';
import { Button, Empty, Field, Note, Panel, Select, Skeleton, TextInput } from './kit';
import { ENTITY, plural, SOURCE, tokenTone } from './labels';

const TOKEN = /(\[[A-Z]+(?:_[A-Z]+)*_\d+\])/;

export function Severity({ level }: { level: ChecklistItem['severity'] }) {
  const common = 'mt-0.5 size-4 shrink-0';
  if (level === 'missing') return <CircleAlert className={`${common} text-rose-700`} role="img" aria-label="Missing" />;
  if (level === 'warning') return <TriangleAlert className={`${common} text-amber-700`} role="img" aria-label="Warning" />;
  return <Info className={`${common} text-sky-700`} role="img" aria-label="Note" />;
}

function MaskedText({ vault, onSelect, onToken }: { vault: VaultState; onSelect: (s: string) => void; onToken: (e: Entity) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const byToken = new Map(vault.entities.map((e) => [e.token, e]));
  const pick = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (text && sel?.anchorNode && box.current?.contains(sel.anchorNode) && box.current.contains(sel.focusNode)) onSelect(text.slice(0, 200));
  };
  return (
    <div
      ref={box}
      onMouseUp={pick}
      onTouchEnd={pick}
      aria-label="Masked text"
      className="max-h-96 overflow-auto rounded-lg bg-slate-50 p-3 text-sm leading-7 whitespace-pre-wrap text-slate-800"
    >
      {vault.maskedText.split(TOKEN).map((part, i) => {
        const e = byToken.get(part);
        if (!e) return <span key={i}>{part}</span>;
        return (
          // A span, not a button, so text can be selected across it.
          <span
            key={i}
            role="button"
            tabIndex={0}
            title={`${e.value} (shown on this device only)`}
            className={`cursor-pointer rounded px-1 py-0.5 text-xs font-medium ring-1 ${tokenTone(part)}`}
            onClick={() => {
              if (!window.getSelection()?.toString()) onToken(e);
            }}
            onKeyDown={(k) => {
              if (k.key === 'Enter' || k.key === ' ') {
                k.preventDefault();
                onToken(e);
              }
            }}
          >
            {part}
          </span>
        );
      })}
    </div>
  );
}

function EntityList({ entities, onToken }: { entities: Entity[]; onToken: (e: Entity) => void }) {
  const remask = useStore((s) => s.remask);
  const groups = [...new Set(entities.map((e) => e.type))];
  return (
    <div className="space-y-3">
      {groups.map((type) => (
        <div key={type}>
          <h4 className="text-xs font-semibold text-slate-500">{ENTITY[type]}</h4>
          <ul className="mt-1 divide-y divide-slate-100">
            {entities.filter((e) => e.type === type).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 text-sm">
                <span className={`rounded px-1 text-xs font-medium ring-1 ${tokenTone(e.token)}`}>{e.token}</span>
                <span className="min-w-0 flex-1 truncate" title={e.value}>{e.value}</span>
                <span className="text-xs text-slate-500">{SOURCE[e.source]} · {e.occurrences}×</span>
                {e.allowed ? (
                  <>
                    <span className="rounded bg-yellow-200 px-1.5 text-xs font-medium text-yellow-950">Unmasked</span>
                    <Button onClick={() => remask(e.id)}>Re-mask</Button>
                  </>
                ) : (
                  <button type="button" className="text-xs text-slate-600 underline" onClick={() => onToken(e)}>Unmask</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ShieldColumn({ className }: { className: string }) {
  const busy = useStore((s) => s.busy);
  const dirty = useStore((s) => s.dirty);
  const offline = useStore((s) => s.offline);
  const jobs = useStore((s) => s.jobs);
  const mask = useStore((s) => s.mask);
  const unmask = useStore((s) => s.unmask);
  const openPreview = useStore((s) => s.openPreview);
  const lock = useLock();
  const [selection, setSelection] = useState('');
  const [type, setType] = useState<EntityType>('PERSON');
  const [pending, setPending] = useState<string>();
  useEffect(() => {
    setSelection('');
    setPending(undefined);
  }, [lock?.mode, busy]);

  if (busy === 'lock') return <Panel title="Privacy shield" className={className}><Skeleton /></Panel>;
  if (!lock) {
    return (
      <Panel title="Privacy shield" className={className}>
        <Empty title="Nothing locked yet">Lock your input to see exactly what is masked before anything can leave this device.</Empty>
      </Panel>
    );
  }
  const entity = lock.vault.entities.find((e) => e.id === pending && !e.allowed);
  const choose = (e: Entity) => setPending(e.id);
  return (
    <Panel title="Privacy shield" className={className} aside={<span className="text-sm text-slate-600">{plural(lock.vault.entities.filter((e) => !e.allowed).length, 'item')} masked</span>}>
      <div className="space-y-5">
        {lock.usedRulesOnly && (
          <Note tone="warn" role="status">On-device AI not available — rules-only masking. Please check the highlights and mask anything missed.</Note>
        )}
        <MaskedText vault={lock.vault} onSelect={setSelection} onToken={choose} />
        {entity && (
          <Note tone="warn" role="alert">
            <p>
              Unmask <strong>{entity.value}</strong> everywhere? It may then be sent to the cloud as it is. The preview shows exactly what will go.
            </p>
            <div className="mt-2 flex gap-2">
              <Button onClick={() => { unmask(entity.id); setPending(undefined); }}>Unmask everywhere</Button>
              <Button tone="quiet" onClick={() => setPending(undefined)}>Keep masked</Button>
            </div>
          </Note>
        )}
        <form
          className="grid grid-cols-2 items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = selection.trim();
            if (value) mask(value, type);
            setSelection('');
            window.getSelection()?.removeAllRanges();
          }}
        >
          <div className="col-span-2">
            <Field label="Missed something? Select it above, or type it here.">
              <TextInput value={selection} onChange={setSelection} />
            </Field>
          </div>
          <Field label="Type"><Select value={type} options={ENTITY} onChange={setType} /></Field>
          <Button type="submit" disabled={!selection.trim()}>Mask this</Button>
        </form>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">What was masked ({lock.vault.entities.length})</summary>
          <div className="mt-2 max-h-80 overflow-auto pr-1"><EntityList entities={lock.vault.entities} onToken={choose} /></div>
        </details>
        <section aria-label="Checklist">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Missing-items checklist</h3>
          {lock.checklist.length === 0 && <p className="text-sm text-slate-500">Nothing missing was found.</p>}
          <ul className="max-h-72 space-y-1.5 overflow-auto">
            {lock.checklist.map((c) => (
              <li key={c.id} className="flex gap-2 text-sm">
                <Severity level={c.severity} />
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
        </section>
        {lock.clauses && lock.clauses.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-slate-800">Clauses found ({lock.clauses.length})</summary>
            <ol className="mt-2 max-h-72 space-y-2 overflow-auto text-sm">
              {lock.clauses.map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{c.title}</span>
                  <span className="block text-slate-600">{c.summary}</span>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <div className="mt-5 space-y-2 border-t border-slate-200 pt-4">
        <Button tone="primary" className="min-h-11 w-full" busy={busy === 'send'} disabled={busy !== undefined || dirty} icon={<Send className="size-4" aria-hidden />} onClick={openPreview}>
          2. Preview &amp; send masked data
        </Button>
        {dirty && <p className="text-sm text-amber-800">Lock again first: the input has changed.</p>}
        {offline && (
          <p className="text-sm text-slate-600">
            {jobs.length > 0 ? `Saved offline — will run the cloud audit when you reconnect (${plural(jobs.length, 'audit')} queued).` : 'You are offline. The audit will be saved and sent when you reconnect.'}
          </p>
        )}
      </div>
    </Panel>
  );
}
