// A stand-in for UI work. It sends nothing, and it is dropped from builds that use the real engine.
import type {
  AuditOutcome, AuditReport, Building, Entity, EntityType, FieldFormInput, LandVaultEngine, LockResult, MaskedText, Mode, ModelStatus, QueuedJob, TelemetryEvent,
} from './contract';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const RATE = 'SAMPLE RATES — Not an official statutory schedule';

const OFFICE_TEXT =
  'TENANCY AGREEMENT between Emeka Okafor of 14 Adeola Bright Street ("the Landlord") and Folake Adeyemi ("the Tenant"). Phone 0800 000 1234. Account 0123456789.\n\n1. RENT: N2,400,000.00 per annum.\n2. TERMINATION: The Landlord may terminate on seven days notice.';
const OFFICE_ENTITIES: [EntityType, string, string, Entity['source']][] = [
  ['PERSON', 'Emeka Okafor', '[PERSON_01]', 'ON_DEVICE'],
  ['PERSON', 'Folake Adeyemi', '[PERSON_02]', 'ON_DEVICE'],
  ['ADDRESS', '14 Adeola Bright Street', '[ADDRESS_01]', 'RULES'],
  ['PHONE', '0800 000 1234', '[PHONE_01]', 'RULES'],
  ['ACCOUNT', '0123456789', '[ACCOUNT_01]', 'RULES'],
];

export function createMockEngine(): LandVaultEngine {
  const noNano = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock') === 'nano-unavailable';
  let status: ModelStatus = noNano ? 'unavailable' : 'downloadable';
  let offline = false;
  let text = '';
  let entities: Entity[] = [];
  let lock: LockResult | undefined;
  let jobs: QueuedJob[] = [];
  let cloudCalls = 0;
  let sent = 0;
  const offlineSubs = new Set<(o: boolean) => void>();
  const queueSubs = new Set<(j: QueuedJob[]) => void>();
  const doneSubs = new Set<(id: string, o: AuditOutcome) => void>();
  const telemetrySubs = new Set<(e: TelemetryEvent) => void>();
  const subscribe = <T>(set: Set<T>, cb: T) => {
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  };
  const emit = (task: TelemetryEvent['task'], modeRequested: TelemetryEvent['modeRequested'], backendUsed: TelemetryEvent['backendUsed']) =>
    telemetrySubs.forEach((cb) =>
      cb({ id: crypto.randomUUID(), at: Date.now(), task, modeRequested, backendUsed, latencyMs: 400, offline, payloadBytes: text.length, ok: true }),
    );

  const masked = () => entities.filter((e) => !e.allowed).reduce((t, e) => t.replaceAll(e.value, e.token), text) as MaskedText;
  const vault = () => {
    entities = entities.map((e) => ({ ...e, occurrences: text.split(e.value).length - 1 }));
    return { maskedText: masked(), entities: entities.map((e) => ({ ...e })) };
  };
  const add = (type: EntityType, value: string, token: string, source: Entity['source']) => {
    if (value && !entities.some((e) => e.value === value)) entities.push({ id: token.slice(1, -1), type, value, token, source, occurrences: 1, allowed: false });
  };
  const local = () => (status === 'ready' ? 'ON_DEVICE' : 'RULES');

  function lockField(form: FieldFormInput): LockResult {
    const token = (i: number) => `[CLAIMANT_${String(i + 1).padStart(2, '0')}]`;
    text = form.claimants.map((c, i) => `Claimant ${i + 1}: ${c.name}\nBeacons: ${c.beaconIds.join(', ')}\nNotes: ${c.notes}`).join('\n\n');
    form.claimants.forEach((c, i) => {
      add('PERSON', c.name, token(i), 'RULES');
      c.beaconIds.forEach((b, n) => add('BEACON', b, `[BEACON_${i + 1}${n + 1}]`, 'RULES'));
    });
    const bungalow: Building = {
      id: 'm', buildingType: 'BUNGALOW', floorAreaSqm: 100, wall: 'SANDCRETE_PLASTERED', roof: 'LONG_SPAN_ALUMINIUM', ceiling: 'PVC', floor: 'TILES',
      openings: 'STEEL_AND_ALUMINIUM', condition: 'GOOD',
    };
    const tokens = form.claimants.map((_, i) => token(i));
    const each = { buildingsKobo: 937_125_000, treesKobo: 54_000_000, cropsKobo: 0, totalKobo: 991_125_000 };
    return {
      mode: 'FIELD',
      vault: vault(),
      usedRulesOnly: local() === 'RULES',
      checklist: tokens.slice(0, 2).map((t, i) =>
        i === 0
          ? { id: 'density', label: `${t}: 45 cocoa stands on 0.08 ha is 563 per ha, above the sample maximum of 500.`, severity: 'warning' as const, claimantToken: t }
          : { id: 'beacon', label: `${t}: no beacon recorded`, severity: 'missing' as const, claimantToken: t },
      ),
      inventory: {
        claimants: tokens.map((t) => ({ token: t, beaconTokens: [], buildings: [bungalow], trees: [], crops: [] })),
        unparsedLines: tokens.slice(0, 1).map((t) => ({ claimantToken: t, line: 'shop at back 12sqm' })),
      },
      compensation: {
        lines: tokens.flatMap((t) => [
          { claimantToken: t, category: 'BUILDING' as const, description: 'Bungalow 100 sqm · plastered sandcrete · long-span · good', quantity: 100, unit: 'SQM' as const, unitRateKobo: 8_500_000, factor: 1.1025, amountKobo: 937_125_000 },
          { claimantToken: t, category: 'TREE' as const, description: 'Cocoa · mature', quantity: 45, unit: 'STANDS' as const, unitRateKobo: 1_200_000, factor: 1, amountKobo: 54_000_000 },
        ]),
        byClaimant: Object.fromEntries(tokens.map((t) => [t, each])),
        totalsByClaimant: Object.fromEntries(tokens.map((t) => [t, each.totalKobo])),
        grandTotalKobo: each.totalKobo * tokens.length,
        rateTableName: RATE,
      },
    };
  }

  const report = (mode: Mode): AuditReport =>
    mode === 'FIELD'
      ? { kind: 'FIELD', summary: 'The enumeration for [CLAIMANT_01] needs a recount.', claimantFlags: [{ claimantToken: '[CLAIMANT_01]', flags: ['Planting density looks high.'] }], recommendations: ['Confirm missing beacons.'] }
      : {
          kind: 'OFFICE', documentType: 'Tenancy agreement', summary: 'The agreement favours [PERSON_01].', missingClauses: ['Rent review'],
          clauses: [{ title: 'Termination', risk: 'HIGH', issue: 'Only the Landlord may terminate.', suggestedRedline: 'Either party may terminate on three months notice.' }],
        };

  const payload = () => JSON.stringify({ mode: lock?.mode, document: masked() }, null, 2);
  const restore = (s: string) => entities.reduce((t, e) => t.replaceAll(e.token, e.value), s);
  const send = async (mode: Mode): Promise<AuditOutcome> => {
    await wait(1200);
    cloudCalls++;
    sent += payload().length;
    emit('CLOUD_AUDIT', 'ONLY_IN_CLOUD', 'CLOUD');
    return { status: 'done', report: report(mode) };
  };

  return {
    getModelStatus: async () => status,
    async enableOnDeviceModel(onProgress) {
      if (noNano) throw new Error('On-device AI is not available.');
      status = 'downloading';
      for (let p = 0; p <= 100; p += 20) {
        onProgress?.(p);
        await wait(300);
      }
      status = 'ready';
    },
    async parseFile(file) {
      const kind = file.name.endsWith('.pdf') ? 'pdf' : file.name.endsWith('.docx') ? 'docx' : 'txt';
      await wait(400);
      return { fileName: file.name, kind, text: OFFICE_TEXT, scanned: file.name.includes('scan') };
    },
    async lockLocally({ mode, fieldForm }) {
      await wait(700);
      entities = [];
      if (mode === 'FIELD') lock = lockField(fieldForm ?? { claimants: [] });
      else {
        text = OFFICE_TEXT;
        OFFICE_ENTITIES.forEach((e) => add(...e));
        lock = {
          mode,
          vault: vault(),
          usedRulesOnly: local() === 'RULES',
          checklist: [{ id: 'rent-review', label: 'No rent review clause found', severity: 'missing' }],
          clauses: [{ id: 'c1', title: 'RENT', summary: 'Annual rent.' }, { id: 'c2', title: 'TERMINATION', summary: 'Landlord only.' }],
        };
      }
      emit('MASK', 'ONLY_ON_DEVICE', local());
      emit(mode === 'FIELD' ? 'STRUCTURE_FIELD' : 'IDENTIFY_CLAUSES', 'PREFER_ON_DEVICE', local());
      emit('CHECKLIST', 'NONE', 'RULES');
      return lock;
    },
    maskSelection(value, type) {
      add(type, value, `[${type}_${String(50 + entities.length)}]`, 'USER');
      entities = entities.map((e) => (e.value === value ? { ...e, allowed: false } : e));
      return vault();
    },
    unmaskEverywhere(id) {
      entities = entities.map((e) => (e.id === id ? { ...e, allowed: true } : e));
      return vault();
    },
    remask(id) {
      entities = entities.map((e) => (e.id === id ? { ...e, allowed: false } : e));
      return vault();
    },
    buildPayloadPreview() {
      const payloadJson = payload();
      const counts: Partial<Record<EntityType, number>> = {};
      for (const e of entities) if (!e.allowed) counts[e.type] = (counts[e.type] ?? 0) + 1;
      const leaks = entities.filter((e) => !e.allowed && payloadJson.includes(e.value)).map((e) => ({ value: e.value, reason: 'Value still present' }));
      const allowedUnmasked = entities.filter((e) => e.allowed).map((e) => e.value);
      return { payloadJson, bytes: payloadJson.length, entityCounts: counts, scan: { ok: leaks.length === 0, leaks, allowedUnmasked } };
    },
    async runCloudAudit() {
      const mode = lock?.mode ?? 'OFFICE';
      if (!offline) return send(mode);
      const job: QueuedJob = { id: crypto.randomUUID(), mode, createdAt: Date.now() };
      jobs = [...jobs, job];
      queueSubs.forEach((cb) => cb(jobs));
      return { status: 'queued', jobId: job.id };
    },
    rehydrateText: restore,
    rehydrateReport: (r) => JSON.parse(restore(JSON.stringify(r))) as AuditReport,
    setSimulatedOffline(on) {
      offline = on;
      offlineSubs.forEach((cb) => cb(on));
      if (on) return;
      const pending = jobs;
      jobs = [];
      void (async () => {
        for (const j of pending) {
          const outcome = await send(j.mode);
          queueSubs.forEach((cb) => cb(jobs));
          doneSubs.forEach((cb) => cb(j.id, outcome));
        }
      })();
    },
    isOffline: () => offline,
    subscribeOffline: (cb) => subscribe(offlineSubs, cb),
    subscribeQueue: (cb) => subscribe(queueSubs, cb),
    subscribeCompletedJobs: (cb) => subscribe(doneSubs, cb),
    subscribeTelemetry: (cb) => subscribe(telemetrySubs, cb),
    getCounters: () => ({ rawFilesSent: 0, entitiesMasked: entities.filter((e) => !e.allowed).length, cloudCalls, maskedBytesSent: sent }),
    exportExcel: async ({ view }) => ({ blob: new Blob(['mock schedule']), fileName: `LandVault_Draft_Schedule_${view.toLowerCase()}_mock.xlsx` }),
    getShorthandTips: () => ['45 mature oil palm, 20 immature cocoa', '0.5ha mature cassava', 'Beacon SC/1234'],
    reset() {
      text = '';
      entities = [];
      lock = undefined;
      jobs = [];
      cloudCalls = 0;
      sent = 0;
      queueSubs.forEach((cb) => cb([]));
    },
  };
}
