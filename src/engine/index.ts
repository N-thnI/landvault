import { initializeApp } from 'firebase/app';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import { CLOUD_MODEL, getFirebase, isFirebaseConfigured } from '../firebase';
import { computeCompensation } from './compensation';
import type {
  AuditOutcome,
  AuditReport,
  EntityType,
  FieldFormInput,
  LandVaultEngine,
  LeakScanResult,
  LockResult,
  MaskedText,
  Mode,
  PayloadPreview,
  QueuedJob,
  TelemetryEvent,
  VaultState,
} from './contract';
import { parseFile } from './fileParser';
import { OnDeviceOnly, PreferOnDevice, readModelStatus } from './hybridAi';
import { nameParts, PrivacyVault, type NewEntity, type VaultSnapshot } from './privacyVault';
import { stripTitles } from './rules';
import { deviceStore, type Store } from './storage';
import { firestoreSync, type SyncRecord } from './sync';
import { fieldChecklist, officeChecklist, rulesOnlyWarning } from './tasks/checklist';
import { cloudAudit, manualReview, NetworkError } from './tasks/cloudAudit';
import { identifyClauses } from './tasks/identifyClauses';
import { maskEntities } from './tasks/maskEntities';
import { structureField, type MaskedClaimant } from './tasks/structureField';
import { byteLength, Emitter, Telemetry } from './telemetry';

export { SHORTHAND_TIPS } from './tasks/structureField';

const LONG_DOCUMENT = 60_000;
const RETRY_MS = 30_000;

interface StoredJob extends QueuedJob {
  payload: MaskedText;
  allow: string[];
}

export interface EngineDeps {
  store?: Store;
  cloudAi?: () => AI | undefined;
  cloudModel?: string;
  sync?: SyncRecord;
}

/** Raw text runs on an app with no real credentials, so it could not authenticate to the cloud. */
function localAi(): AI {
  const fake = 'on-device-only';
  const app = initializeApp({ apiKey: fake, projectId: fake, appId: fake }, `${fake}-${crypto.randomUUID()}`);
  return getAI(app, { backend: new GoogleAIBackend() });
}

function mapStrings<T>(value: T, f: (s: string) => string): T {
  if (typeof value === 'string') return f(value) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => mapStrings(v, f)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, f)])) as T;
  }
  return value;
}

function splitBeacons(value: string | undefined): string[] {
  return (value ?? '')
    .split(/[,;\n]+|\s+(?:and|&)\s+/)
    .map((b) => b.trim())
    .filter(Boolean);
}

const blocked = (reason: string): LeakScanResult => ({ ok: false, leaks: [{ value: '', reason }], allowedUnmasked: [] });

class Engine implements LandVaultEngine {
  readonly #vault = new PrivacyVault();
  readonly #telemetry = new Telemetry();
  readonly #offlineEvents = new Emitter<boolean>();
  readonly #queueEvents = new Emitter<QueuedJob[]>();
  readonly #doneEvents = new Emitter<{ jobId: string; outcome: AuditOutcome }>();
  readonly #device: OnDeviceOnly;
  readonly #prefer: PreferOnDevice;
  readonly #store: Store;
  readonly #cloudAi: () => AI | undefined;
  readonly #cloudModel: string;
  readonly #sync: SyncRecord;
  readonly #ready: Promise<void>;

  #lock: LockResult | undefined;
  #preview: string | undefined;
  #jobs: StoredJob[] = [];
  #simulated = false;
  #downloading = false;
  #flushing = false;
  #epoch = 0;
  #cloudCalls = 0;
  #bytesSent = 0;
  #saving: Promise<void> = Promise.resolve();
  #retry: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: EngineDeps) {
    const local = localAi();
    this.#device = new OnDeviceOnly(local);
    this.#prefer = new PreferOnDevice(local);
    this.#store = deps.store ?? deviceStore();
    this.#cloudAi = deps.cloudAi ?? (() => (isFirebaseConfigured() ? getFirebase().ai : undefined));
    this.#cloudModel = deps.cloudModel ?? CLOUD_MODEL;
    this.#sync = deps.sync ?? firestoreSync;
    this.#ready = this.#load();
    if (typeof window !== 'undefined') {
      const changed = () => this.#connectionChanged();
      window.addEventListener('online', changed);
      window.addEventListener('offline', changed);
    }
    void this.#ready.then(() => this.#flush());
  }

  // --- On-device model ---

  async getModelStatus() {
    const status = await readModelStatus();
    return this.#downloading && status === 'downloadable' ? ('downloading' as const) : status;
  }

  async enableOnDeviceModel(onProgress?: (pct: number) => void): Promise<void> {
    this.#downloading = true;
    try {
      await this.#device.download((f) => onProgress?.(Math.round(f * 100)));
      onProgress?.(100);
    } finally {
      this.#downloading = false;
    }
  }

  // --- Lock ---

  parseFile(file: File) {
    return parseFile(file);
  }

  async lockLocally(input: { mode: Mode; text?: string; fieldForm?: FieldFormInput }): Promise<LockResult> {
    await this.#ready;
    this.#preview = undefined;
    this.#lock = undefined;
    const result =
      input.mode === 'FIELD'
        ? await this.#lockField(input.fieldForm ?? { claimants: [], notes: '' }, input.text)
        : await this.#lockOffice(input.text ?? '');
    this.#lock = result;
    this.#save();
    return result;
  }

  async #lockOffice(text: string): Promise<LockResult> {
    const complete = await this.#maskDocument(text, []);
    const masked = this.#vault.maskedText;
    const clauses = await identifyClauses(masked, this.#prefer, this.#telemetry, this.isOffline());
    const checklist = this.#recordChecklist(masked, () => officeChecklist(masked));
    if (!complete) checklist.unshift(rulesOnlyWarning());
    return { mode: 'OFFICE', vault: this.#vault.state(), checklist, clauses, usedRulesOnly: !complete };
  }

  async #lockField(form: FieldFormInput, extra?: string): Promise<LockResult> {
    const notes = [form.notes, extra].filter(Boolean).join('\n');
    const people = form.claimants.filter((c) => c.name.trim());
    const known: NewEntity[] = people.flatMap((c): NewEntity[] => [
      { type: 'PERSON', value: c.name, source: 'RULES', claimant: true },
      ...(c.phone?.trim() ? [{ type: 'PHONE' as const, value: c.phone, source: 'RULES' as const }] : []),
      ...(c.gps?.trim() ? [{ type: 'GPS' as const, value: c.gps, source: 'RULES' as const }] : []),
      ...splitBeacons(c.beacons).map((value) => ({ type: 'BEACON' as const, value, source: 'RULES' as const })),
    ]);
    const header = people
      .map((c, i) =>
        [
          `Claimant ${i + 1}: ${c.name}`,
          c.phone?.trim() ? `Phone: ${c.phone}` : '',
          c.plotSizeHa !== undefined ? `Plot size: ${c.plotSizeHa} ha` : '',
          c.beacons?.trim() ? `Beacons: ${c.beacons}` : '',
          c.gps?.trim() ? `GPS: ${c.gps}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      )
      .join('\n\n');
    const complete = await this.#maskDocument(`${header}\n\nNotes:\n${notes}`, known);

    const claimants: MaskedClaimant[] = [];
    const facts: { token: string; gps: boolean; phone: boolean }[] = [];
    const seen = new Set<string>();
    let shared = false;
    for (const c of people) {
      const token = this.#vault.tokenFor(c.name);
      if (!token) continue;
      // Rows keep their position, so "C2:" in the notes always means row 2.
      claimants.push({
        token,
        beaconTokens: splitBeacons(c.beacons).flatMap((b) => this.#vault.tokenFor(b) ?? []),
        ...(c.plotSizeHa !== undefined ? { plotSizeHa: c.plotSizeHa } : {}),
      });
      facts.push({ token, gps: Boolean(c.gps?.trim()), phone: Boolean(c.phone?.trim()) });
      const parts = nameParts(stripTitles(c.name));
      if (parts.some((p) => seen.has(p))) shared = true;
      parts.forEach((p) => seen.add(p));
    }
    const inventory = await structureField(this.#vault.mask(notes), claimants, this.#prefer, this.#telemetry, this.isOffline());
    // A line read on its own may look different to the rules than it did in context.
    inventory.unparsedLines.forEach((l) => this.#vault.absorb(l));
    inventory.unparsedLines = inventory.unparsedLines.map((l) => this.#vault.mask(l));
    const compensation = computeCompensation(inventory);
    const checklist = this.#recordChecklist(this.#vault.maskedText, () =>
      fieldChecklist(inventory, facts, shared, form.claimants.length - people.length),
    );
    if (!complete) checklist.unshift(rulesOnlyWarning());
    return { mode: 'FIELD', vault: this.#vault.state(), checklist, inventory, compensation, usedRulesOnly: !complete };
  }

  /** Returns true when the on-device model checked the whole text. */
  async #maskDocument(text: string, known: NewEntity[]): Promise<boolean> {
    this.#vault.setText(text);
    // One at a time, so claimant numbers follow the form: row 1 is [CLAIMANT_01].
    for (const entity of known) this.#vault.add([entity]);
    const { entities, complete } = await maskEntities(text, this.#device, this.#telemetry, this.isOffline());
    this.#vault.addRuleMatches();
    this.#vault.add(entities);
    this.#vault.addRuleMatches();
    return complete;
  }

  #recordChecklist<T>(masked: MaskedText, run: () => T): T {
    const started = performance.now();
    const out = run();
    this.#telemetry.record({
      task: 'CHECKLIST',
      modeRequested: 'NONE',
      backendUsed: 'RULES',
      latencyMs: Math.round(performance.now() - started),
      offline: this.isOffline(),
      payloadBytes: byteLength(masked),
      ok: true,
    });
    return out;
  }

  // --- Manual masking ---

  maskSelection(value: string, type: EntityType): VaultState {
    return this.#changed(this.#vault.maskSelection(value, type));
  }

  unmaskEverywhere(entityId: string): VaultState {
    return this.#changed(this.#vault.setAllowed(entityId, true));
  }

  remask(entityId: string): VaultState {
    return this.#changed(this.#vault.setAllowed(entityId, false));
  }

  #changed(state: VaultState): VaultState {
    this.#preview = undefined; // the user must look again
    if (this.#lock) this.#lock = { ...this.#lock, vault: state };
    this.#save();
    return state;
  }

  // --- Preview and send ---

  #payload(): string {
    const lock = this.#lock;
    if (!lock) return '{}';
    const clean = <T>(v: T): T => mapStrings(v, (s) => this.#vault.mask(s));
    const checklist = lock.checklist.filter((c) => c.id !== 'rules-only').map(({ label, severity }) => ({ label, severity }));
    const body =
      lock.mode === 'FIELD'
        ? { inventory: clean(lock.inventory), compensation: clean(lock.compensation), checklist: clean(checklist) }
        : this.#vault.maskedText.length > LONG_DOCUMENT && lock.clauses?.length
          ? { clauses: clean(lock.clauses), checklist: clean(checklist) }
          : { document: this.#vault.maskedText, checklist: clean(checklist) };
    return JSON.stringify({ mode: lock.mode, ...body }, null, 2);
  }

  buildPayloadPreview(): PayloadPreview {
    const payloadJson = this.#payload();
    const scan = this.#lock ? this.#vault.leakScan(payloadJson) : blocked('Lock a document first');
    const entityCounts: PayloadPreview['entityCounts'] = {};
    for (const e of this.#vault.state().entities) {
      if (!e.allowed && payloadJson.includes(e.token)) entityCounts[e.type] = (entityCounts[e.type] ?? 0) + 1;
    }
    this.#preview = payloadJson;
    return { payloadJson, bytes: byteLength(payloadJson), entityCounts, scan };
  }

  async runCloudAudit(): Promise<AuditOutcome> {
    await this.#ready;
    const payload = this.#payload();
    if (!this.#lock || this.#preview !== payload) return { status: 'blocked', scan: blocked('Preview the payload before sending') };
    const scan = this.#vault.leakScan(payload);
    if (!scan.ok) return { status: 'blocked', scan };
    const job: StoredJob = {
      id: crypto.randomUUID(),
      mode: this.#lock.mode,
      createdAt: Date.now(),
      payload: payload as MaskedText,
      allow: this.#vault.allowedIds(),
    };
    if (this.isOffline()) return this.#enqueue(job);
    const epoch = this.#epoch;
    try {
      return await this.#send(job);
    } catch (e) {
      // After reset() the token map is gone, so there is nothing to queue for.
      if (e instanceof NetworkError && epoch === this.#epoch) return this.#enqueue(job);
      return { status: 'done', report: manualReview(job.mode, 'The cloud audit could not be completed.') };
    }
  }

  async #send(job: StoredJob): Promise<AuditOutcome> {
    // Scanned again at the last moment: masking may have changed while the job waited.
    const scan = this.#vault.leakScan(job.payload, { allow: job.allow });
    if (!scan.ok) return { status: 'blocked', scan };
    const ai = this.#cloudAi();
    if (!ai) return { status: 'done', report: manualReview(job.mode, 'The cloud audit is not set up for this site.') };
    const epoch = this.#epoch;
    const report = await cloudAudit(job.mode, job.payload, ai, this.#cloudModel, this.#telemetry, (bytes) => {
      this.#cloudCalls++;
      this.#bytesSent += bytes;
    });
    if (epoch === this.#epoch) this.#syncRecord(job, report);
    return { status: 'done', report };
  }

  /** Runs only after the user confirmed the send. Values they chose to unmask never reach Firestore. */
  #syncRecord(job: StoredJob, report: AuditReport): void {
    const { mode, inventory, compensation, checklist } = JSON.parse(job.payload) as Record<string, unknown>;
    const record = JSON.stringify({ mode, inventory, compensation, checklist, report, createdAt: job.createdAt });
    if (this.#vault.leakScan(record, { allow: [] }).ok) this.#sync(job.id, record);
  }

  // --- Restore ---

  rehydrateText(text: string): string {
    return this.#vault.rehydrate(text);
  }

  rehydrateReport(report: AuditReport): AuditReport {
    const r = (s: string) => this.#vault.rehydrate(s);
    if (report.kind === 'FIELD') {
      return {
        ...report,
        summary: r(report.summary),
        claimantFlags: report.claimantFlags.map((c) => ({ claimantToken: r(c.claimantToken), flags: c.flags.map(r) })),
        recommendations: report.recommendations.map(r),
      };
    }
    return {
      ...report,
      documentType: r(report.documentType),
      summary: r(report.summary),
      clauses: report.clauses.map((c) => ({
        ...c,
        title: r(c.title),
        issue: r(c.issue),
        ...(c.suggestedRedline !== undefined ? { suggestedRedline: r(c.suggestedRedline) } : {}),
      })),
      missingClauses: report.missingClauses.map(r),
    };
  }

  // --- Offline ---

  setSimulatedOffline(on: boolean): void {
    if (this.#simulated === on) return;
    this.#simulated = on;
    this.#connectionChanged();
  }

  isOffline(): boolean {
    return this.#simulated || (typeof navigator !== 'undefined' && navigator.onLine === false);
  }

  subscribeOffline(cb: (offline: boolean) => void) {
    return this.#offlineEvents.subscribe(cb);
  }

  /** Also called once with the jobs saved before a refresh. */
  subscribeQueue(cb: (jobs: QueuedJob[]) => void) {
    let active = true;
    const off = this.#queueEvents.subscribe(cb);
    void this.#ready.then(() => {
      if (active && this.#jobs.length > 0) cb(this.#publicJobs());
    });
    return () => {
      active = false;
      off();
    };
  }

  subscribeCompletedJobs(cb: (jobId: string, outcome: AuditOutcome) => void) {
    return this.#doneEvents.subscribe(({ jobId, outcome }) => cb(jobId, outcome));
  }

  #connectionChanged(): void {
    this.#offlineEvents.emit(this.isOffline());
    void this.#flush();
  }

  #publicJobs(): QueuedJob[] {
    return this.#jobs.map(({ id, mode, createdAt }) => ({ id, mode, createdAt }));
  }

  #enqueue(job: StoredJob): AuditOutcome {
    this.#jobs.push(job);
    this.#save();
    this.#queueEvents.emit(this.#publicJobs());
    if (!this.isOffline()) this.#scheduleRetry();
    return { status: 'queued', jobId: job.id };
  }

  #scheduleRetry(): void {
    clearTimeout(this.#retry);
    this.#retry = setTimeout(() => void this.#flush(), RETRY_MS);
  }

  async #flush(): Promise<void> {
    await this.#ready;
    if (this.#flushing) return;
    this.#flushing = true;
    try {
      while (this.#jobs.length > 0 && !this.isOffline()) {
        const job = this.#jobs[0];
        let outcome: AuditOutcome;
        try {
          outcome = await this.#send(job);
        } catch (e) {
          if (e instanceof NetworkError) {
            if (this.#jobs.length > 0) this.#scheduleRetry();
            return;
          }
          outcome = { status: 'done', report: manualReview(job.mode, 'The cloud audit could not be completed.') };
        }
        // reset() may have discarded the job while it ran.
        if (!this.#jobs.some((j) => j.id === job.id)) continue;
        this.#jobs = this.#jobs.filter((j) => j.id !== job.id);
        this.#save();
        this.#queueEvents.emit(this.#publicJobs());
        this.#doneEvents.emit({ jobId: job.id, outcome });
      }
    } finally {
      this.#flushing = false;
    }
  }

  // --- Telemetry and session ---

  subscribeTelemetry(cb: (e: TelemetryEvent) => void) {
    return this.#telemetry.subscribe(cb);
  }

  getCounters() {
    return {
      rawFilesSent: 0 as const,
      entitiesMasked: this.#vault.state().entities.filter((e) => !e.allowed).length,
      cloudCalls: this.#cloudCalls,
      maskedBytesSent: this.#bytesSent,
    };
  }

  /** Clears the token map and any queued job, which could not be restored without it. */
  reset(): void {
    this.#epoch++;
    clearTimeout(this.#retry);
    this.#vault.clear();
    this.#lock = undefined;
    this.#preview = undefined;
    this.#jobs = [];
    this.#cloudCalls = 0;
    this.#bytesSent = 0;
    this.#save();
    this.#queueEvents.emit([]);
  }

  #save(): void {
    const vault = this.#vault.snapshot();
    const jobs = structuredClone(this.#jobs);
    this.#saving = this.#saving
      .then(async () => {
        await this.#store.set('vault', vault);
        await this.#store.set('jobs', jobs);
      })
      .catch(() => undefined);
  }

  async #load(): Promise<void> {
    const epoch = this.#epoch;
    try {
      const [vault, jobs] = await Promise.all([this.#store.get<VaultSnapshot>('vault'), this.#store.get<StoredJob[]>('jobs')]);
      if (epoch !== this.#epoch) return; // reset() ran first
      if (vault) this.#vault.restore(vault);
      if (jobs) this.#jobs = jobs;
    } catch {
      // Start empty.
    }
  }
}

export function createEngine(deps: EngineDeps = {}): LandVaultEngine {
  return new Engine(deps);
}
