import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, FileSpreadsheet, Printer } from 'lucide-react';
import type { ChecklistItem, CompensationResult, FieldAuditReport, LockResult, OfficeAuditReport } from '../engine/contract';
import { engine } from '../state/engine';
import { useLock, useStore } from '../state/store';
import { Button, Empty, Note, Panel, Skeleton } from './kit';
import { DRAFT, factor, LINE_UNIT, naira, number, plural, SAMPLE_BADGE } from './labels';
import { Severity } from './ShieldColumn';

type Show = (token: string) => string;

function Schedule({ result, checklist, show }: { result: CompensationResult; checklist: ChecklistItem[]; show: Show }) {
  const [open, setOpen] = useState<string>();
  const rows = Object.entries(result.byClaimant);
  const sum = (k: 'buildingsKobo' | 'treesKobo' | 'cropsKobo') => rows.reduce((n, [, t]) => n + t[k], 0);
  const cell = 'px-1.5 py-2 text-right text-xs whitespace-nowrap tabular-nums';
  return (
    <section aria-label="Compensation schedule">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Compensation schedule</h3>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-950">{SAMPLE_BADGE}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-xs text-slate-600">
              <th scope="col" className="py-2 pr-2 text-left font-medium">Claimant</th>
              {['Buildings (₦)', 'Economic trees (₦)', 'Economic crops (₦)', 'Total (₦)'].map((h) => <th key={h} scope="col" className="px-2 py-2 text-right font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(([token, t]) => {
              const items = checklist.filter((c) => c.claimantToken === token);
              const notable = items.filter((c) => c.severity !== 'info');
              const expanded = open === token;
              return (
                <Fragment key={token}>
                  <tr className="border-b border-slate-100 align-top">
                    <th scope="row" className="py-2 pr-2 text-left font-medium">
                      <button type="button" aria-expanded={expanded} className="inline-flex items-start gap-1 text-left" onClick={() => setOpen(expanded ? undefined : token)}>
                        {expanded ? <ChevronDown className="no-print mt-0.5 size-4 shrink-0" aria-hidden /> : <ChevronRight className="no-print mt-0.5 size-4 shrink-0" aria-hidden />}
                        {show(token)}
                      </button>
                      {notable.length > 0 && <span className="mt-1 block text-xs font-normal text-amber-800">{notable.some((c) => c.id.startsWith('density')) ? 'Density warning · ' : ''}{plural(notable.length, 'point')} to check</span>}
                    </th>
                    <td className={cell}>{naira(t.buildingsKobo)}</td>
                    <td className={cell}>{naira(t.treesKobo)}</td>
                    <td className={cell}>{naira(t.cropsKobo)}</td>
                    <td className={`${cell} font-semibold`}>{naira(t.totalKobo)}</td>
                  </tr>
                  <tr className={expanded ? 'bg-slate-50' : 'hidden print:table-row'}>
                    <td colSpan={5} className="space-y-2 px-2 py-2">
                      <ul className="space-y-1">
                        {result.lines.filter((l) => l.claimantToken === token).map((l, i) => (
                          <li key={i} className="flex justify-between gap-x-4">
                            <span>
                              {l.description}
                              <span className="block text-xs text-slate-600">{number(l.quantity)} {LINE_UNIT[l.unit]} × {naira(l.unitRateKobo)} × {factor(l.factor)}</span>
                            </span>
                            <span className="shrink-0 tabular-nums">{naira(l.amountKobo)}</span>
                          </li>
                        ))}
                      </ul>
                      <ul className="space-y-1">
                        {items.map((c) => <li key={c.id} className="flex gap-2 text-xs"><Severity level={c.severity} />{c.label.replace(`${token}: `, '')}</li>)}
                      </ul>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-300 font-semibold">
              <th scope="row" className="py-2 text-left">Grand total</th>
              <td className={cell}>{naira(sum('buildingsKobo'))}</td>
              <td className={cell}>{naira(sum('treesKobo'))}</td>
              <td className={cell}>{naira(sum('cropsKobo'))}</td>
              <td className={cell}>{naira(result.grandTotalKobo)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Unparsed({ lock, show }: { lock: LockResult; show: Show }) {
  const lines = lock.inventory?.unparsedLines ?? [];
  if (lines.length === 0) return null;
  return (
    <Note tone="warn">
      <p className="font-medium">{plural(lines.length, 'note line')} not valued. Add manually in the form if needed:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {lines.map((l, i) => <li key={i}>{l.claimantToken ? `${show(l.claimantToken)}: ` : ''}{show(l.line)}</li>)}
      </ul>
    </Note>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

function FieldMemo({ report }: { report: FieldAuditReport }) {
  return (
    <section aria-label="Cloud audit" className="space-y-3">
      <h3 className="text-sm font-semibold">Consistency audit</h3>
      <p className="text-sm leading-6 whitespace-pre-wrap">{report.summary}</p>
      {report.claimantFlags.filter((c) => c.flags.length > 0).map((c, i) => <List key={i} title={c.claimantToken} items={c.flags} />)}
      <List title="Recommendations" items={report.recommendations} />
    </section>
  );
}

const RISK = { HIGH: 'bg-rose-100 text-rose-900', MEDIUM: 'bg-amber-100 text-amber-950', LOW: 'bg-emerald-100 text-emerald-900' } as const;
const RISK_LABEL = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' } as const;

function OfficeMemo({ report }: { report: OfficeAuditReport }) {
  const [copied, setCopied] = useState<number>();
  return (
    <section aria-label="Clause audit" className="space-y-4">
      <p className="text-sm"><span className="font-semibold">Document type:</span> {report.documentType}</p>
      <p className="text-sm leading-6 whitespace-pre-wrap">{report.summary}</p>
      {report.clauses.map((c, i) => (
        <article key={i} className="break-inside-avoid rounded-lg border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-sm font-semibold">{c.title}</h4>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${RISK[c.risk]}`}>{RISK_LABEL[c.risk]} risk</span>
          </div>
          <p className="mt-1 text-sm">{c.issue}</p>
          {c.suggestedRedline && (
            <div className="mt-2 rounded bg-teal-50 p-2 text-sm text-teal-950">
              <p><span className="font-medium">Suggested redline:</span> {c.suggestedRedline}</p>
              <Button
                tone="quiet"
                className="no-print"
                onClick={() => {
                  void navigator.clipboard.writeText(c.suggestedRedline ?? '').then(() => setCopied(i), () => undefined);
                }}
              >
                {copied === i ? 'Copied' : 'Copy redline'}
              </Button>
            </div>
          )}
        </article>
      ))}
      <List title="Missing clauses" items={report.missingClauses} />
    </section>
  );
}

export function ReportColumn({ className }: { className: string }) {
  const mode = useStore((s) => s.mode);
  const shown = useStore((s) => s.reports[s.mode]);
  const showReal = useStore((s) => s.showReal);
  const setShowReal = useStore((s) => s.setShowReal);
  const busy = useStore((s) => s.busy);
  const dirty = useStore((s) => s.dirty);
  const counters = useStore((s) => s.counters);
  const exportExcel = useStore((s) => s.exportExcel);
  const lock = useLock();
  const title = mode === 'FIELD' ? 'Draft compensation report' : 'Legal risk & clause audit memo';
  const show: Show = (token) => (showReal ? engine.rehydrateText(token) : token);
  const report = shown && (showReal ? engine.rehydrateReport(shown.report) : shown.report);
  const nothing = !report && !(mode === 'FIELD' && lock?.compensation);
  return (
    <Panel title={title} className={`print-area ${className}`}>
      <p className="print-only watermark" aria-hidden>DRAFT</p>
      {busy === 'lock' ? (
        <Skeleton />
      ) : nothing ? (
        busy === 'send' ? <Skeleton /> : <Empty title="No report yet">{mode === 'FIELD' ? 'The compensation schedule appears as soon as you lock. The audit follows when you send.' : 'The clause audit appears here after you preview and send masked data.'}</Empty>
      ) : (
        <div className="space-y-5">
          <p className="text-xs font-medium text-slate-600">{mode === 'FIELD' ? DRAFT : 'DRAFT — For review by a qualified legal practitioner'}</p>
          <div className="no-print space-y-2">
            <div className="flex flex-wrap gap-2">
              <div role="group" aria-label="Names shown" className="flex rounded-lg bg-slate-100 p-1">
                {([[true, 'Real names'], [false, 'Masked tokens']] as const).map(([real, label]) => (
                  <button key={label} type="button" aria-pressed={showReal === real} onClick={() => setShowReal(real)} className={`rounded-md px-3 py-1 text-sm font-medium ${showReal === real ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {mode === 'FIELD' && lock && (
                <Button busy={busy === 'export'} disabled={dirty || busy !== undefined} icon={<FileSpreadsheet className="size-4" aria-hidden />} onClick={() => void exportExcel()}>Export Excel (.xlsx)</Button>
              )}
              <Button disabled={dirty && mode === 'FIELD'} icon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>Print / Save PDF</Button>
            </div>
            {showReal && <p className="text-sm text-amber-800">Contains real names — internal use only.</p>}
            {dirty && lock && <p className="text-sm text-amber-800">Out of date: lock again before exporting or printing.</p>}
          </div>
          {mode === 'FIELD' && lock?.compensation && (
            <>
              <Schedule result={lock.compensation} checklist={lock.checklist} show={show} />
              <Unparsed lock={lock} show={show} />
            </>
          )}
          {busy === 'send' && <Skeleton />}
          {shown?.earlier && <Note tone="warn">This audit was queued for an earlier version of the input.</Note>}
          {report?.kind === 'FIELD' && <FieldMemo report={report} />}
          {report?.kind === 'OFFICE' && <OfficeMemo report={report} />}
          {mode === 'FIELD' && !report && busy !== 'send' && <p className="no-print text-sm text-slate-500">The consistency audit appears here after you preview and send masked data.</p>}
          <footer className="border-t border-slate-200 pt-3 text-xs text-slate-600">
            On-device masking{counters.cloudCalls > 0 ? '; the cloud saw masked data only' : '; nothing sent to the cloud yet'}
            {lock?.vault.entities.some((e) => e.allowed) ? ', apart from items you chose to unmask' : ''} · {counters.entitiesMasked} entities masked · {counters.rawFilesSent} raw files sent. This tool does not provide legal advice.
          </footer>
        </div>
      )}
    </Panel>
  );
}
