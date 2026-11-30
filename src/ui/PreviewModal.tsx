import { useEffect, useRef } from 'react';
import { CircleCheck, Send } from 'lucide-react';
import type { EntityType } from '../engine/contract';
import { useStore } from '../state/store';
import { Button, Note } from './kit';
import { bytes, ENTITY } from './labels';

export function PreviewModal() {
  const preview = useStore((s) => s.preview);
  const entities = useStore((s) => s.lock?.vault.entities);
  const offline = useStore((s) => s.offline);
  const close = useStore((s) => s.closePreview);
  const send = useStore((s) => s.send);
  const remask = useStore((s) => s.remask);
  const maskLeak = useStore((s) => s.maskLeak);
  const ref = useRef<HTMLDialogElement>(null);
  const open = preview !== undefined;
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={close} aria-labelledby="preview-title" className="no-print m-auto w-[min(56rem,calc(100vw-2rem))] rounded-xl p-0 text-slate-900 backdrop:bg-slate-900/50">
      {preview && (
        <div className="space-y-4 p-6">
          <div>
            <h2 id="preview-title" className="text-lg font-semibold">This is exactly what will be sent</h2>
            <p className="text-sm text-slate-600">{bytes(preview.bytes)} of masked data. No file is sent.</p>
          </div>
          <ul className="flex flex-wrap gap-2 text-sm">
            {(Object.entries(preview.entityCounts) as [EntityType, number][]).map(([t, n]) => (
              <li key={t} className="rounded-full bg-slate-100 px-2.5 py-0.5">{ENTITY[t]}: <span className="font-medium tabular-nums">{n}</span></li>
            ))}
          </ul>
          {preview.scan.ok ? (
            <Note tone="good" role="status">
              <span className="flex items-center gap-2">
                <CircleCheck className="size-4 shrink-0" aria-hidden />
                {preview.scan.allowedUnmasked.length > 0 ? 'No other known names or numbers found.' : 'No real names or numbers found by the leak scan. Read it through before sending.'}
              </span>
            </Note>
          ) : (
            <Note tone="bad" role="alert">
              <p className="font-medium">Sending is blocked. Mask these first:</p>
              <ul className="mt-2 space-y-1.5">
                {preview.scan.leaks.map((l) => (
                  <li key={l.value + l.reason} className="flex flex-wrap items-center gap-2">
                    <span>{l.value ? <><strong>{l.value}</strong> — {l.reason}</> : l.reason}</span>
                    {l.value && <Button onClick={() => maskLeak(l.value)}>Mask this</Button>}
                  </li>
                ))}
              </ul>
            </Note>
          )}
          {preview.scan.allowedUnmasked.map((v) => {
            const e = entities?.find((x) => x.value === v && x.allowed);
            return (
              <Note key={v} tone="warn" role="status">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span>1 item will be sent unmasked: <strong>{v}</strong></span>
                  {e && <Button onClick={() => remask(e.id)}>Re-mask</Button>}
                </span>
              </Note>
            );
          })}
          <pre tabIndex={0} aria-label="Payload" className="max-h-[45vh] overflow-auto rounded-lg bg-slate-900 p-4 text-xs whitespace-pre-wrap text-slate-100">{preview.payloadJson}</pre>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={close}>Cancel</Button>
            <Button tone="primary" disabled={!preview.scan.ok} icon={<Send className="size-4" aria-hidden />} onClick={() => void send()}>
              {offline ? 'Save and send when online' : 'Send masked data'}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
