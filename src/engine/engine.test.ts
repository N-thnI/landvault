// End to end through the real Firebase SDK, with only the network stubbed.
import { initializeApp } from 'firebase/app';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditOutcome, OfficeAuditReport, TelemetryEvent } from './contract';
import { createEngine, type EngineDeps } from './index';
import { memoryStore } from './storage';
import { SITE, SITE_SECRETS, TENANCY, TENANCY_SECRETS } from './testFixtures';

const ai = getAI(initializeApp({ apiKey: 'fake', projectId: 'fake', appId: 'fake' }, 'engine-test'), { backend: new GoogleAIBackend() });

let bodies: string[] = [];
let replies: (string | Error | number)[] = [];
let synced: string[] = [];

const office: OfficeAuditReport = {
  kind: 'OFFICE',
  documentType: 'Tenancy agreement',
  summary: 'Between [PERSON_01] and PERSON_02.',
  clauses: [{ title: 'Termination', risk: 'HIGH', issue: 'One-sided', suggestedRedline: "[PERSON_02]'s right to end" }],
  missingClauses: ['Rent review'],
};
const field = { kind: 'FIELD', summary: 'Review [CLAIMANT_01].', claimantFlags: [{ claimantToken: '[CLAIMANT_01]', flags: ['density'] }], recommendations: [] };

beforeEach(() => {
  bodies = [];
  synced = [];
  replies = [];
  vi.stubGlobal('fetch', async (url: unknown, init?: { body?: unknown }) => {
    bodies.push(`${String(url)}\n${String(init?.body)}`);
    const reply = replies.shift() ?? JSON.stringify(office);
    if (reply instanceof Error) throw reply;
    if (typeof reply === 'number') return new Response('{"error":{"message":"no"}}', { status: reply, statusText: 'Error' });
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: reply }] }, finishReason: 'STOP' }] }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const make = (deps: EngineDeps = {}) =>
  createEngine({ store: memoryStore(), cloudAi: () => ai, cloudModel: 'test-model', sync: (_id, json) => synced.push(json), ...deps });

function leaked(secrets: string[], texts: string[]): string[] {
  const all = texts.join('\n').toLowerCase();
  return secrets.filter((s) => all.includes(s.toLowerCase()) || all.includes(JSON.stringify(s).slice(1, -1).toLowerCase()));
}

/** A stand-in for Gemini Nano. `answer` sees the prompt text. */
function stubNano(answer: (prompt: string) => string) {
  vi.stubGlobal('LanguageModel', {
    availability: async () => 'available',
    create: async () => ({ prompt: async (c: unknown) => answer(JSON.stringify(c)), destroy() {} }),
  });
}

describe('office flow without Gemini Nano', () => {
  it('locks by rules, sends only masked data, and restores names', async () => {
    const e = make();
    const events: TelemetryEvent[] = [];
    e.subscribeTelemetry((t) => events.push(t));
    const lock = await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    expect(lock.usedRulesOnly).toBe(true);
    expect(bodies).toEqual([]); // locking never touches the network
    expect(lock.clauses?.map((c) => c.title)).toEqual(['PREMISES', 'TERM', 'RENT', 'REPAIRS', 'SUBLETTING', 'TERMINATION', 'DISPUTES']);
    const ids = lock.checklist.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['rules-only', 'rent-review', 'break', 'one-sided', 'law']));
    expect(ids).not.toContain('deposit');

    const preview = e.buildPayloadPreview();
    expect(preview.scan).toEqual({ ok: true, leaks: [], allowedUnmasked: [] });
    expect(leaked(TENANCY_SECRETS, [preview.payloadJson])).toEqual([]);
    expect(preview.entityCounts.PERSON).toBe(3);

    const out = await e.runCloudAudit();
    expect(out).toEqual({ status: 'done', report: office });
    expect(bodies).toHaveLength(1);
    const sent = JSON.parse(bodies[0].slice(bodies[0].indexOf('\n') + 1)) as { contents: { parts: { text: string }[] }[] };
    expect(sent.contents[0].parts[0].text).toBe(preview.payloadJson); // exactly what was previewed
    expect(leaked(TENANCY_SECRETS, bodies)).toEqual([]);
    expect(leaked(lock.vault.entities.map((x) => x.value), bodies)).toEqual([]);
    expect(leaked(TENANCY_SECRETS, synced)).toEqual([]);
    expect(synced).toHaveLength(1);

    const real = e.rehydrateReport(office) as OfficeAuditReport;
    const names = lock.vault.entities.filter((x) => x.type === 'PERSON').map((x) => x.value);
    expect(real.summary).toBe(`Between ${names[0]} and ${names[1]}.`);
    expect(real.clauses[0].suggestedRedline).toBe(`${names[1]}'s right to end`);
    expect(e.rehydrateText(lock.vault.maskedText)).toBe(TENANCY);

    expect(events.map((x) => [x.task, x.modeRequested, x.backendUsed])).toEqual([
      ['MASK', 'ONLY_ON_DEVICE', 'RULES'],
      ['IDENTIFY_CLAUSES', 'PREFER_ON_DEVICE', 'RULES'],
      ['CHECKLIST', 'NONE', 'RULES'],
      ['CLOUD_AUDIT', 'ONLY_IN_CLOUD', 'CLOUD'],
    ]);
    expect(e.getCounters()).toMatchObject({ rawFilesSent: 0, cloudCalls: 1, maskedBytesSent: preview.bytes });
  });

  it('refuses to send before a preview, or after masking changes', async () => {
    const e = make();
    expect((await e.runCloudAudit()).status).toBe('blocked');
    const lock = await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    expect((await e.runCloudAudit()).status).toBe('blocked');
    e.buildPayloadPreview();
    e.maskSelection('roof', 'OTHER');
    expect((await e.runCloudAudit()).status).toBe('blocked');
    const id = lock.vault.entities[0].id;
    e.unmaskEverywhere(id);
    const p = e.buildPayloadPreview();
    expect(p.scan.allowedUnmasked).toEqual([lock.vault.entities[0].value]);
    expect(bodies).toEqual([]);
    expect((await e.runCloudAudit()).status).toBe('done');
    e.remask(id);
    expect(e.buildPayloadPreview().scan.allowedUnmasked).toEqual([]);
  });

  it('keeps deliberately unmasked names out of Firestore', async () => {
    const e = make();
    const lock = await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    e.unmaskEverywhere(lock.vault.entities.find((x) => x.value.includes('Okafor'))!.id);
    e.buildPayloadPreview();
    replies = [JSON.stringify({ ...office, summary: 'Emeka Okafor is the landlord.' })];
    expect((await e.runCloudAudit()).status).toBe('done');
    expect(synced).toEqual([]);
  });

  it('retries once on a bad reply, then degrades', async () => {
    const e = make();
    await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    e.buildPayloadPreview();
    replies = ['not json', JSON.stringify(office)];
    expect(await e.runCloudAudit()).toEqual({ status: 'done', report: office });
    replies = ['{"kind":"OFFICE"}', '{}'];
    const out = await e.runCloudAudit();
    expect(out.status === 'done' && out.report.summary).toContain('Needs manual review');
    expect(leaked(TENANCY_SECRETS, bodies)).toEqual([]);
  });

  it('reports a rejected request without throwing', async () => {
    const e = make();
    await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    e.buildPayloadPreview();
    replies = [403];
    const out = await e.runCloudAudit();
    expect(out.status === 'done' && out.report.summary).toContain('403');
  });

  it('says so when the cloud is not configured', async () => {
    const e = make({ cloudAi: () => undefined });
    await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    e.buildPayloadPreview();
    const out = await e.runCloudAudit();
    expect(out.status === 'done' && out.report.summary).toContain('not set up');
  });
});

describe('with Gemini Nano', () => {
  it('masks what the rules cannot see, with no network call', async () => {
    const text = 'Meet at the blue mosque beside Basira stall. Nothing else here.';
    stubNano(() => JSON.stringify({ entities: [{ value: 'Basira', type: 'PERSON' }, { value: 'blue mosque', type: 'ADDRESS' }, { value: 'Invented Person', type: 'PERSON' }] }));
    const e = make();
    const lock = await e.lockLocally({ mode: 'OFFICE', text });
    expect(lock.usedRulesOnly).toBe(false);
    expect(lock.vault.maskedText).toBe('Meet at the [ADDRESS_01] beside [PERSON_01] stall. Nothing else here.');
    expect(lock.vault.entities.every((x) => x.source === 'ON_DEVICE')).toBe(true);
    expect(bodies).toEqual([]);
  });

  it('falls back to rules, never the cloud, when the model misbehaves', async () => {
    for (const answer of [() => 'garbage', () => { throw new Error('crash'); }]) {
      stubNano(answer);
      const lock = await make().lockLocally({ mode: 'OFFICE', text: TENANCY });
      expect(lock.usedRulesOnly).toBe(true);
      expect(leaked(TENANCY_SECRETS, [lock.vault.maskedText])).toEqual([]);
    }
    expect(bodies).toEqual([]);
  });

  it('gives the structuring and clause prompts masked text only', async () => {
    const prompts: string[] = [];
    stubNano((p) => {
      prompts.push(p);
      return '{"entities":[],"clauses":[],"items":[]}';
    });
    const e = make();
    await e.lockLocally({ mode: 'OFFICE', text: TENANCY });
    await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    const masked = prompts.filter((p) => p.includes('Summarise each clause') || p.includes('Turn these field notes'));
    expect(masked.length).toBeGreaterThanOrEqual(2);
    expect(leaked([...TENANCY_SECRETS, ...SITE_SECRETS], masked)).toEqual([]);
  });

  it('rejects an invented count from the model', async () => {
    stubNano((p) => (p.includes('Turn these field notes') ? JSON.stringify({ items: [{ line: 0, claimantToken: '[CLAIMANT_01]', name: 'Cocoa', count: 900 }] }) : '{"entities":[]}'));
    const lock = await make().lockLocally({ mode: 'FIELD', fieldForm: { claimants: [{ name: 'Emeka Okafor' }], notes: 'cocoa roughly 40 by the river' } });
    expect(lock.inventory).toMatchObject({ items: [], unparsedLines: ['cocoa roughly 40 by the river'] });
  });
});

describe('field flow, offline, no Gemini Nano', () => {
  it('locks, computes, queues, then completes on reconnect', async () => {
    const e = make();
    const done: [string, AuditOutcome][] = [];
    const queue: number[] = [];
    const offline: boolean[] = [];
    e.subscribeCompletedJobs((id, o) => done.push([id, o]));
    e.subscribeQueue((j) => queue.push(j.length));
    e.subscribeOffline((o) => offline.push(o));
    e.setSimulatedOffline(true);
    expect(e.isOffline()).toBe(true);

    const lock = await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    const tokens = ['[CLAIMANT_01]', '[CLAIMANT_02]', '[CLAIMANT_03]'];
    expect(lock.inventory?.claimants.map((c) => c.token).sort()).toEqual(tokens);
    expect(lock.inventory?.claimants.map((c) => c.token)).toEqual(tokens);
    const [c1, c2, c3] = lock.inventory!.claimants.map((c) => c.token);
    const t = lock.compensation!.totalsByClaimant;
    expect(t[c1]).toBe((40 * 12_000 + 12 * 15_000 * 0.5 + 20 * 2_500 + 120 * 85_000) * 100);
    expect(t[c2]).toBe((2000 * 250 + 1_200_000 + 10 * 12_000 + 5 * 12_000 * 0.25) * 100);
    expect(t[c3]).toBe(0);
    // The line for unknown claimant 9 is not credited to anyone.
    expect(lock.inventory!.unparsedLines).toContain('Cocoa 500 mature');
    const labels = lock.checklist.map((c) => c.label);
    expect(labels).toContain(`${c3}: GPS not recorded`);
    expect(labels).toContain(`${c3}: Plantain maturity not recorded, so it is valued at zero`);
    expect(lock.inventory!.claimants[2].beaconTokens).toHaveLength(1);

    const preview = e.buildPayloadPreview();
    expect(preview.scan).toEqual({ ok: true, leaks: [], allowedUnmasked: [] });
    expect(leaked(SITE_SECRETS, [preview.payloadJson, JSON.stringify({ ...lock, vault: lock.vault.maskedText })])).toEqual([]);

    const out = await e.runCloudAudit();
    expect(out.status).toBe('queued');
    expect(bodies).toEqual([]);

    replies = [JSON.stringify(field)];
    e.setSimulatedOffline(false);
    await vi.waitFor(() => expect(done).toHaveLength(1));
    expect(done[0]).toEqual([out.status === 'queued' && out.jobId, { status: 'done', report: field }]);
    expect(leaked(SITE_SECRETS, [...bodies, ...synced])).toEqual([]);
    expect(queue).toEqual([1, 0]);
    expect(offline).toEqual([true, false]);
  });

  it('finishes after a refresh and restores the right names', async () => {
    const store = memoryStore();
    const before = make({ store });
    before.setSimulatedOffline(true);
    await before.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    before.buildPayloadPreview();
    await before.runCloudAudit();
    await vi.waitFor(async () => expect(await store.get<unknown[]>('jobs')).toHaveLength(1));

    replies = [JSON.stringify(field)];
    const after = make({ store });
    const done: AuditOutcome[] = [];
    after.subscribeCompletedJobs((_id, o) => done.push(o));
    await vi.waitFor(() => expect(done).toHaveLength(1));
    const o = done[0];
    const first = before.rehydrateText('[CLAIMANT_01]');
    expect(first).not.toContain('CLAIMANT');
    expect(o.status === 'done' && after.rehydrateReport(o.report).summary).toBe(`Review ${first}.`);
  });

  it('keeps a queued report correct after another document is locked', async () => {
    const e = make();
    e.setSimulatedOffline(true);
    await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    const first = e.rehydrateText('[CLAIMANT_01]');
    await e.lockLocally({ mode: 'FIELD', fieldForm: { claimants: [{ name: 'Zubelum Arodiogbu' }], notes: 'Cocoa 4 mature' } });
    expect(e.rehydrateText('[CLAIMANT_01]')).toBe(first);
    expect(e.rehydrateText('[CLAIMANT_04]')).toBe('Zubelum Arodiogbu');
  });

  it('blocks a queued job if something in it is masked later', async () => {
    const e = make();
    const done: AuditOutcome[] = [];
    e.subscribeCompletedJobs((_id, o) => done.push(o));
    e.setSimulatedOffline(true);
    await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    e.buildPayloadPreview();
    await e.runCloudAudit();
    e.maskSelection('shrine', 'OTHER');
    e.setSimulatedOffline(false);
    await vi.waitFor(() => expect(done[0]?.status).toBe('blocked'));
    expect(bodies).toEqual([]);
  });

  it('queues when the network drops mid-send, and retries', async () => {
    const e = make();
    await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    e.buildPayloadPreview();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    replies = [new TypeError('Failed to fetch'), JSON.stringify(field)];
    const done: AuditOutcome[] = [];
    e.subscribeCompletedJobs((_id, o) => done.push(o));
    expect((await e.runCloudAudit()).status).toBe('queued');
    await vi.advanceTimersByTimeAsync(30_000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(done[0]).toEqual({ status: 'done', report: field }));
  });

  it('reset clears everything', async () => {
    const e = make();
    e.setSimulatedOffline(true);
    await e.lockLocally({ mode: 'FIELD', fieldForm: SITE });
    e.buildPayloadPreview();
    await e.runCloudAudit();
    e.reset();
    expect(e.rehydrateText('[CLAIMANT_01]')).toBe('[CLAIMANT_01]');
    e.setSimulatedOffline(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(bodies).toEqual([]);
  });
});
