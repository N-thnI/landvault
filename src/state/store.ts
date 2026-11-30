import { create } from 'zustand';
import sampleTenancy from '../data/sampleTenancy.txt?raw';
import { SAMPLE_SITE } from '../data/sampleSite';
import type {
  AuditOutcome, AuditReport, ClaimantInput, EntityType, LockResult, Mode, ModelStatus, ParsedFile, PayloadPreview, PrivacyCounters, QueuedJob, TelemetryEvent, VaultState,
} from '../engine/contract';
import { engine } from './engine';

const FORM_KEY = 'landvault-field-form';

/** For selects that start empty. The engine leaves incomplete rows out and the checklist says so. */
export const blank = <T extends string>(): T => '' as string as T;

export function newClaimant(): ClaimantInput {
  return { id: crypto.randomUUID(), name: '', beaconIds: [], buildings: [], trees: [], crops: [], notes: '' };
}

function loadForm(): ClaimantInput[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FORM_KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length > 0) return (saved as Partial<ClaimantInput>[]).map((c) => ({ ...newClaimant(), ...c }));
  } catch {
    // Start with an empty form.
  }
  return [newClaimant()];
}

function saveForm(claimants: ClaimantInput[]): void {
  try {
    localStorage.setItem(FORM_KEY, JSON.stringify(claimants));
  } catch {
    // The form still works. It just won't survive a refresh.
  }
}

export interface ShownReport {
  report: AuditReport;
  /** The report answers an older lock than the one on screen. */
  earlier: boolean;
}

interface State {
  mode: Mode;
  step: 1 | 2 | 3;
  claimants: ClaimantInput[];
  active: string;
  file: ParsedFile | undefined;
  lock: LockResult | undefined;
  dirty: boolean;
  reports: Partial<Record<Mode, ShownReport>>;
  showReal: boolean;
  busy: 'parse' | 'lock' | 'send' | 'export' | undefined;
  error: string | undefined;
  toast: string | undefined;
  preview: PayloadPreview | undefined;
  modelStatus: ModelStatus;
  downloadPct: number | undefined;
  offline: boolean;
  simulated: boolean;
  jobs: QueuedJob[];
  events: TelemetryEvent[];
  counters: PrivacyCounters;

  setMode(mode: Mode): void;
  setStep(step: 1 | 2 | 3): void;
  setActive(id: string): void;
  updateClaimant(id: string, patch: Partial<ClaimantInput>): void;
  addClaimant(): void;
  removeClaimant(id: string): void;
  loadSampleSite(): void;
  loadSampleTenancy(): void;
  openFile(file: File): Promise<void>;
  lockNow(): Promise<void>;
  mask(value: string, type: EntityType): void;
  unmask(id: string): void;
  remask(id: string): void;
  openPreview(): void;
  closePreview(): void;
  maskLeak(value: string): void;
  send(): Promise<void>;
  setShowReal(on: boolean): void;
  exportExcel(): Promise<void>;
  enableModel(): Promise<void>;
  toggleOffline(): void;
  dismissError(): void;
  jobDone(jobId: string, outcome: AuditOutcome): void;
  reset(): void;
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

let lockSeq = 0;
let session = 0;
const jobLocks = new Map<string, number>();
let toastTimer: ReturnType<typeof setTimeout> | undefined;

const initialForm = loadForm();

export const useStore = create<State>()((set, get) => {
  const toast = (text: string) => {
    clearTimeout(toastTimer);
    set({ toast: text });
    toastTimer = setTimeout(() => set({ toast: undefined }), 6000);
  };
  const setForm = (claimants: ClaimantInput[], active = get().active) => {
    saveForm(claimants);
    set({ claimants, active, dirty: get().lock?.mode === 'FIELD' ? true : get().dirty });
  };
  const setFile = (file: ParsedFile) => set({ file, error: undefined, dirty: get().lock?.mode === 'OFFICE' ? true : get().dirty });
  const setVault = (vault: VaultState) => {
    const { lock } = get();
    if (lock) set({ lock: { ...lock, vault }, counters: engine.getCounters() });
  };
  const showReport = (report: AuditReport, earlier: boolean) =>
    set({ reports: { ...get().reports, [report.kind]: { report, earlier } }, counters: engine.getCounters() });
  const finish = (outcome: AuditOutcome, earlier: boolean) => {
    if (outcome.status === 'done') {
      showReport(outcome.report, earlier);
      toast(outcome.report.summary.startsWith('Needs manual review') ? 'Cloud audit needs manual review.' : 'Cloud audit finished.');
    } else if (outcome.status === 'blocked') {
      set({ error: 'A queued audit was not sent: the masking changed after you approved it. Preview and send again.' });
    }
  };

  return {
    mode: 'FIELD',
    step: 1,
    claimants: initialForm,
    active: initialForm[0].id,
    file: undefined,
    lock: undefined,
    dirty: false,
    reports: {},
    showReal: false,
    busy: undefined,
    error: undefined,
    toast: undefined,
    preview: undefined,
    modelStatus: 'checking',
    downloadPct: undefined,
    offline: engine.isOffline(),
    simulated: false,
    jobs: [],
    events: [],
    counters: engine.getCounters(),

    setMode: (mode) => set({ mode, step: 1, error: undefined }),
    setStep: (step) => set({ step }),
    setActive: (active) => set({ active }),
    updateClaimant: (id, patch) => setForm(get().claimants.map((c) => (c.id === id ? { ...c, ...patch } : c))),
    addClaimant: () => {
      const c = newClaimant();
      setForm([...get().claimants, c], c.id);
    },
    removeClaimant: (id) => {
      const rest = get().claimants.filter((c) => c.id !== id);
      const next = rest.length > 0 ? rest : [newClaimant()];
      setForm(next, next.some((c) => c.id === get().active) ? get().active : next[0].id);
    },
    loadSampleSite: () => {
      set({ mode: 'FIELD', step: 1, error: undefined });
      setForm(structuredClone(SAMPLE_SITE), SAMPLE_SITE[0].id);
    },
    loadSampleTenancy: () => {
      set({ mode: 'OFFICE', step: 1 });
      setFile({ fileName: 'sample-tenancy.txt', kind: 'txt', text: sampleTenancy, scanned: false });
    },
    openFile: async (file) => {
      const s = session;
      set({ busy: 'parse', error: undefined });
      try {
        const parsed = await engine.parseFile(file);
        if (s === session) setFile(parsed);
      } catch (e) {
        const known = e instanceof Error && e.name === 'UnsupportedFileError';
        if (s === session) set({ error: known ? message(e, '') : 'That file could not be read. Try another copy, or a .docx or .txt version.' });
      } finally {
        if (s === session) set({ busy: undefined });
      }
    },
    lockNow: async () => {
      const { mode, claimants, file } = get();
      const s = session;
      set({ busy: 'lock', error: undefined, preview: undefined });
      try {
        const lock = await engine.lockLocally(mode === 'FIELD' ? { mode, fieldForm: { claimants } } : { mode, text: file?.text ?? '' });
        if (s !== session) return;
        lockSeq++;
        set({ lock, dirty: false, step: 2, reports: { ...get().reports, [mode]: undefined }, counters: engine.getCounters() });
      } catch {
        if (s === session) set({ lock: undefined, error: 'Locking did not finish. Nothing was sent. Please try again.' });
      } finally {
        if (s === session) set({ busy: undefined });
      }
    },
    mask: (value, type) => setVault(engine.maskSelection(value, type)),
    unmask: (id) => setVault(engine.unmaskEverywhere(id)),
    remask: (id) => {
      setVault(engine.remask(id));
      if (get().preview) set({ preview: engine.buildPayloadPreview() });
    },
    openPreview: () => set({ preview: engine.buildPayloadPreview() }),
    closePreview: () => set({ preview: undefined }),
    maskLeak: (value) => {
      setVault(engine.maskSelection(value, 'OTHER'));
      set({ preview: engine.buildPayloadPreview() });
    },
    send: async () => {
      const s = session;
      const seq = lockSeq;
      set({ busy: 'send', preview: undefined, error: undefined });
      try {
        const outcome = await engine.runCloudAudit();
        if (s !== session) return;
        if (outcome.status === 'queued') {
          jobLocks.set(outcome.jobId, seq);
          toast('Saved offline — will run the cloud audit when you reconnect.');
        } else if (outcome.status === 'blocked') {
          set({ preview: engine.buildPayloadPreview(), error: 'Not sent. Please check the preview again.' });
        } else {
          finish(outcome, false);
          set({ step: 3 });
        }
      } catch {
        if (s === session) set({ error: 'The cloud audit could not be completed. Please try again.' });
      } finally {
        if (s === session) set({ busy: undefined, counters: engine.getCounters() });
      }
    },
    setShowReal: (showReal) => set({ showReal }),
    exportExcel: async () => {
      set({ busy: 'export', error: undefined });
      try {
        const { blob, fileName } = await engine.exportExcel({ view: get().showReal ? 'REAL' : 'MASKED' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (e) {
        set({ error: message(e, 'The Excel file could not be created.') });
      } finally {
        set({ busy: undefined });
      }
    },
    enableModel: async () => {
      // No await before this call: Chrome needs the click itself.
      const work = engine.enableOnDeviceModel((pct) => set({ downloadPct: pct }));
      set({ modelStatus: 'downloading', downloadPct: 0 });
      try {
        await work;
      } catch {
        set({ error: 'The on-device AI could not be downloaded. Masking still works with rules and your own highlights.' });
      }
      set({ modelStatus: await engine.getModelStatus(), downloadPct: undefined });
    },
    toggleOffline: () => {
      const simulated = !get().simulated;
      set({ simulated });
      engine.setSimulatedOffline(simulated);
    },
    dismissError: () => set({ error: undefined }),
    jobDone: (jobId, outcome) => {
      finish(outcome, jobLocks.get(jobId) !== lockSeq);
      jobLocks.delete(jobId);
    },
    reset: () => {
      session++;
      lockSeq++;
      jobLocks.clear();
      engine.reset();
      const c = newClaimant();
      saveForm([c]);
      set({
        claimants: [c], active: c.id, file: undefined, lock: undefined, dirty: false, reports: {}, showReal: false, busy: undefined, error: undefined,
        toast: undefined, preview: undefined, events: [], step: 1, counters: engine.getCounters(),
      });
    },
  };
});

// Subscriptions live as long as the page.
engine.subscribeCompletedJobs((id, outcome) => useStore.getState().jobDone(id, outcome));
engine.subscribeOffline((offline) => useStore.setState({ offline }));
engine.subscribeQueue((jobs) => useStore.setState({ jobs }));
engine.subscribeTelemetry((e) => useStore.setState({ events: [e, ...useStore.getState().events].slice(0, 12), counters: engine.getCounters() }));
void engine.getModelStatus().then((modelStatus) => useStore.setState({ modelStatus }));

/** The lock on screen, if it belongs to the current mode. */
export const useLock = () => useStore((s) => (s.lock?.mode === s.mode ? s.lock : undefined));
