import { useRef, useState } from 'react';
import { FileText, LockKeyhole, Upload } from 'lucide-react';
import { useLock, useStore } from '../state/store';
import { FieldForm } from './FieldForm';
import { Button, Note, Panel } from './kit';
import { BACKEND } from './labels';

function OfficeInput() {
  const file = useStore((s) => s.file);
  const busy = useStore((s) => s.busy);
  const openFile = useStore((s) => s.openFile);
  const loadTenancy = useStore((s) => s.loadSampleTenancy);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void openFile(f);
  };
  return (
    <div className="space-y-4">
      <div
        className={`rounded-xl border-2 border-dashed p-6 text-center ${over ? 'border-teal-600 bg-teal-50' : 'border-slate-300'}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!busy) take(e.dataTransfer.files);
        }}
      >
        <Upload className="mx-auto mb-2 size-6 text-slate-500" aria-hidden />
        <p className="mb-3 text-sm text-slate-600">Drop a .pdf, .docx or .txt file here. It is read in this browser.</p>
        <Button busy={busy === 'parse'} disabled={busy !== undefined} onClick={() => input.current?.click()}>Choose a file</Button>
        <input
          ref={input}
          type="file"
          aria-label="Document file"
          accept=".pdf,.docx,.txt"
          className="hidden"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <Button className="w-full" disabled={busy !== undefined} onClick={loadTenancy}>Load sample tenancy</Button>
      <p className="text-sm text-slate-600">
        Download the sample file:{' '}
        {['pdf', 'docx'].map((ext, i) => (
          <span key={ext}>
            {i > 0 && ' or '}
            <a className="font-medium text-teal-800 underline" href={`/samples/sample-tenancy.${ext}`} download>.{ext}</a>
          </span>
        ))}
      </p>
      {file && (
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <FileText className="size-4 text-slate-500" aria-hidden />
            <span className="truncate">{file.fileName}</span>
          </p>
          {file.scanned ? (
            <div className="mt-2"><Note tone="warn">Scanned document detected — OCR coming next. Use a typed PDF, .docx or .txt for now.</Note></div>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-500">{file.text.length.toLocaleString('en-NG')} characters, read on this device</p>
              <pre className="mt-2 max-h-72 overflow-auto rounded bg-slate-50 p-2 font-sans text-xs whitespace-pre-wrap text-slate-700">{file.text}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function InputColumn({ className }: { className: string }) {
  const mode = useStore((s) => s.mode);
  const claimants = useStore((s) => s.claimants);
  const file = useStore((s) => s.file);
  const busy = useStore((s) => s.busy);
  const dirty = useStore((s) => s.dirty);
  const status = useStore((s) => s.modelStatus);
  const masked = useStore((s) => s.events.find((e) => e.task === 'MASK'));
  const lockNow = useStore((s) => s.lockNow);
  const lock = useLock();
  const ready = mode === 'FIELD' ? claimants.some((c) => c.name.trim()) : Boolean(file && !file.scanned && file.text.trim());
  return (
    <Panel title={mode === 'FIELD' ? 'Field capture' : 'Document'} className={className}>
      <fieldset disabled={busy === 'lock' || busy === 'send'} className="min-w-0">
        {mode === 'FIELD' ? <FieldForm /> : <OfficeInput />}
      </fieldset>
      <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
        {status === 'unavailable' && <p className="text-sm text-slate-600 lg:hidden">Open on a laptop with Chrome to use on-device AI. Capture and rules-only masking work here.</p>}
        <Button tone="primary" className="min-h-11 w-full" disabled={!ready || busy !== undefined} busy={busy === 'lock'} icon={<LockKeyhole className="size-4" aria-hidden />} onClick={() => void lockNow()}>
          1. Lock secrets &amp; structure locally
        </Button>
        {!ready && <p className="text-sm text-slate-500">{mode === 'FIELD' ? 'Add a claimant name or load the sample site.' : 'Choose a document or load the sample tenancy.'}</p>}
        {lock && dirty && <Note tone="warn" role="status">The input changed after locking. Lock again to update the results.</Note>}
        {lock && !dirty && masked && <p className="text-sm text-slate-600" role="status">Masked by: {BACKEND[masked.backendUsed]}{masked.backendUsed === 'ON_DEVICE' ? ' and rules' : ''}. Locking sent nothing.</p>}
      </div>
    </Panel>
  );
}
