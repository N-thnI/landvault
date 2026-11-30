import { X } from 'lucide-react';
import { useStore } from './state/store';
import { InputColumn } from './ui/InputColumn';
import { Note } from './ui/kit';
import { PreviewModal } from './ui/PreviewModal';
import { ReportColumn } from './ui/ReportColumn';
import { ShieldColumn } from './ui/ShieldColumn';
import { TopBar } from './ui/TopBar';

const STEPS = [
  [1, 'Input'],
  [2, 'Privacy shield'],
  [3, 'Report'],
] as const;

export default function App() {
  const step = useStore((s) => s.step);
  const setStep = useStore((s) => s.setStep);
  const error = useStore((s) => s.error);
  const dismiss = useStore((s) => s.dismissError);
  const toast = useStore((s) => s.toast);
  const status = useStore((s) => s.modelStatus);
  // Small screens show one step at a time. Printing always shows the report.
  const at = (n: 1 | 2 | 3) => (step === n ? '' : 'max-lg:hidden');
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar />
      <main className="mx-auto max-w-[1680px] space-y-4 px-4 py-4">
        <div className="no-print space-y-3">
          {status === 'downloadable' && <Note tone="info">Download the on-device AI before heading to site. It needs a connection once, then works offline.</Note>}
          {error && (
            <Note tone="bad" role="alert">
              <span className="flex items-center justify-between gap-3">
                {error}
                <button type="button" aria-label="Dismiss" onClick={dismiss}><X className="size-4" aria-hidden /></button>
              </span>
            </Note>
          )}
          <nav aria-label="Steps" className="flex gap-2 lg:hidden">
            {STEPS.map(([n, label]) => (
              <button key={n} type="button" aria-current={step === n ? 'step' : undefined} onClick={() => setStep(n)} className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium ${step === n ? 'bg-teal-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>
                {n}. {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]">
          <InputColumn className={`no-print ${at(1)}`} />
          <ShieldColumn className={`no-print ${at(2)}`} />
          <ReportColumn className={at(3)} />
        </div>
      </main>
      <PreviewModal />
      <div role="status" aria-live="polite" className="no-print fixed bottom-4 left-4 z-40">
        {toast && <p className="rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">{toast}</p>}
      </div>
    </div>
  );
}
