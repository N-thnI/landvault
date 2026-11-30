import { Cloud, Download, LockKeyhole, Settings2, Wifi, WifiOff } from 'lucide-react';
import type { Backend, Mode } from '../engine/contract';
import { useStore } from '../state/store';
import { Button, Menu } from './kit';
import { BACKEND, bytes, MODEL, TASK } from './labels';

const ICONS: Record<Backend, typeof Cloud> = { ON_DEVICE: LockKeyhole, CLOUD: Cloud, RULES: Settings2 };
const PILL: Record<Backend, string> = {
  ON_DEVICE: 'bg-teal-100 text-teal-900',
  CLOUD: 'bg-sky-100 text-sky-900',
  RULES: 'bg-slate-200 text-slate-800',
};
const ROUTES: [string, string, string][] = [
  ['Mask names and places', 'ONLY_ON_DEVICE + rules', 'Raw text, stays here'],
  ['Structure notes, find clauses', 'PREFER_ON_DEVICE', 'Masked text'],
  ['Compensation, Excel', 'No AI', 'Quantities and sample rates'],
  ['Audit and memo', 'ONLY_IN_CLOUD', 'Masked payload you approved'],
];
const MODES: [Mode, string][] = [
  ['FIELD', 'Field Enumeration'],
  ['OFFICE', 'Office Document Vault'],
];

function BrainPill() {
  const events = useStore((s) => s.events);
  const busy = useStore((s) => s.busy);
  const counters = useStore((s) => s.counters);
  const last = events[0];
  const backend: Backend = busy === 'send' ? 'CLOUD' : (last?.backendUsed ?? 'RULES');
  const Icon = ICONS[backend];
  return (
    <Menu
      className="block"
      label={
        <span
          key={last?.id ?? 'none'}
          aria-live="polite"
          className={`pill-flash inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-medium ${PILL[backend]} ${busy ? 'animate-pulse' : ''}`}
        >
          <Icon className="size-4" aria-hidden />
          {last || busy ? BACKEND[backend] : 'No AI used yet'}
        </span>
      }
    >
      <div className="w-96 max-w-full space-y-4">
        <div>
          <h3 className="mb-2 font-semibold">Recent steps</h3>
          {events.length === 0 && <p className="text-slate-500">Nothing has run yet.</p>}
          <ul className="max-h-56 space-y-1.5 overflow-auto">
            {events.map((e) => {
              const I = ICONS[e.backendUsed];
              return (
                <li key={e.id} className="flex items-start gap-2">
                  <I className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {TASK[e.task]}
                    <span className="block text-xs text-slate-500">
                      {e.modeRequested === 'NONE' ? 'No AI' : e.modeRequested} → {BACKEND[e.backendUsed]}
                      {e.ok ? '' : ' · incomplete'}
                    </span>
                  </span>
                  <span className="text-right text-xs tabular-nums text-slate-500">
                    {e.latencyMs} ms
                    <span className="block">{bytes(e.payloadBytes)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 font-semibold">What runs where</h3>
          <table className="w-full text-left text-xs">
            <tbody>
              {ROUTES.map(([task, mode, sees]) => (
                <tr key={task} className="border-t border-slate-200 align-top">
                  <td className="py-1.5 pr-2">{task}</td>
                  <td className="py-1.5 pr-2 font-medium">{mode}</td>
                  <td className="py-1.5 text-slate-600">{sees}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-600">Masked data sent this session: {bytes(counters.maskedBytesSent)}</p>
      </div>
    </Menu>
  );
}

function ModelChip() {
  const status = useStore((s) => s.modelStatus);
  const pct = useStore((s) => s.downloadPct);
  const enable = useStore((s) => s.enableModel);
  if (status === 'downloadable') {
    return (
      <Button onClick={() => void enable()} icon={<Download className="size-4" aria-hidden />}>
        Download on-device AI
      </Button>
    );
  }
  return (
    <span
      title={status === 'unavailable' ? 'Use Chrome on desktop, version 139 or later' : undefined}
      className={`inline-flex min-h-9 items-center rounded-full px-3 text-sm ${status === 'ready' ? 'bg-teal-100 text-teal-900' : 'bg-slate-100 text-slate-700'}`}
    >
      {MODEL[status]}
      {pct !== undefined && <span className="ml-1 tabular-nums">{pct}%</span>}
    </span>
  );
}

export function TopBar() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const offline = useStore((s) => s.offline);
  const simulated = useStore((s) => s.simulated);
  const toggleOffline = useStore((s) => s.toggleOffline);
  const jobs = useStore((s) => s.jobs);
  const counters = useStore((s) => s.counters);
  const busy = useStore((s) => s.busy);
  const reset = useStore((s) => s.reset);
  const loadSite = useStore((s) => s.loadSampleSite);
  const loadTenancy = useStore((s) => s.loadSampleTenancy);
  const confirmReset = () => {
    if (window.confirm('Reset the session? This clears the form, the token map and any queued audit.')) reset();
  };
  return (
    <header className="no-print border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-teal-700 text-white">
            <LockKeyhole className="size-5" aria-hidden />
          </span>
          <h1 className="text-lg font-semibold text-slate-900">LandVault</h1>
        </div>
        <div role="group" aria-label="Mode" className="flex rounded-lg bg-slate-100 p-1">
          {MODES.map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={busy !== undefined}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${mode === m ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <BrainPill />
          <ModelChip />
          <button
            type="button"
            role="switch"
            aria-checked={simulated}
            onClick={toggleOffline}
            className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-medium ${simulated ? 'bg-amber-200 text-amber-950' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            Simulate offline: {simulated ? 'on' : 'off'}
          </button>
          <span className="inline-flex min-h-9 items-center gap-1.5 text-sm text-slate-700" role="status">
            {offline ? <WifiOff className="size-4 text-amber-700" aria-hidden /> : <Wifi className="size-4 text-teal-700" aria-hidden />}
            {offline ? 'Offline' : 'Online'}
            {jobs.length > 0 && <span className="rounded-full bg-amber-200 px-2 text-xs font-medium text-amber-950">{jobs.length} queued</span>}
          </span>
          <Menu className="inline-flex min-h-9 items-center border border-slate-300 px-3 text-sm font-medium" label="Demo">
            <div className="flex w-52 flex-col items-stretch gap-1">
              <Button tone="quiet" disabled={busy !== undefined} onClick={loadSite}>Load sample site</Button>
              <Button tone="quiet" disabled={busy !== undefined} onClick={loadTenancy}>Load sample tenancy</Button>
              <Button tone="quiet" onClick={toggleOffline}>Toggle offline</Button>
              <Button tone="danger" onClick={confirmReset}>Reset session</Button>
            </div>
          </Menu>
        </div>
      </div>
      <div className="border-t border-slate-100">
        <dl className="mx-auto flex max-w-[1680px] flex-wrap gap-x-6 gap-y-1 px-4 py-1.5 text-xs text-slate-600">
          {[
            ['Raw files sent', counters.rawFilesSent],
            ['Entities masked', counters.entitiesMasked],
            ['Cloud calls (masked)', counters.cloudCalls],
          ].map(([label, n]) => (
            <div key={label} className="flex gap-1">
              <dt>{label}:</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{n}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}
