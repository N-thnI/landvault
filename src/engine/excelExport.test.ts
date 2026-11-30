import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { FieldFormInput, LockResult } from './contract';
import { DRAFT_HEADER, excelFileName, FIRST_ROW, SHEETS } from './excelExport';
import { createEngine } from './index';
import { memoryStore } from './storage';
import { SITE, SITE_SECRETS } from './testFixtures';

async function run(form: FieldFormInput, view: 'REAL' | 'MASKED') {
  const e = createEngine({ store: memoryStore(), cloudAi: () => undefined, sync: () => undefined });
  const lock: LockResult = await e.lockLocally({ mode: 'FIELD', fieldForm: form });
  const { blob, fileName } = await e.exportExcel({ view });
  const bytes = await blob.arrayBuffer();
  const wb = XLSX.read(bytes, { cellFormula: true, cellNF: true, cellText: false });
  return { e, lock, wb, fileName, bytes, sheet: (n: 0 | 1 | 2) => wb.Sheets[SHEETS[n]] };
}

const times = (n: number): FieldFormInput => ({ claimants: Array.from({ length: n }, (_, i) => ({ ...SITE.claimants[i % 3], name: `${SITE.claimants[i % 3].name} ${'ABCDEFGHIJ'[i]}bara` })) });

/** Adds up the cells a SUM formula points at. */
function evaluate(ws: XLSX.WorkSheet, f: string): number {
  const m = /^SUM\((.+)\)$/.exec(f)!;
  const { s, e } = XLSX.utils.decode_range(m[1]);
  let total = 0;
  for (let r = s.r; r <= e.r; r++) for (let c = s.c; c <= e.c; c++) total += Math.round(Number((ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined)?.v ?? 0) * 100);
  return total;
}

describe('exportExcel', () => {
  it('has three sheets with the draft header', async () => {
    const { wb } = await run(SITE, 'MASKED');
    expect(wb.SheetNames).toEqual([...SHEETS]);
    for (const n of wb.SheetNames) expect((wb.Sheets[n].A1 as XLSX.CellObject).v).toBe(DRAFT_HEADER);
  });

  it.each([1, 2, 3, 7, 10])('formula ranges follow %i claimants', async (n) => {
    const { sheet, lock } = await run(times(n), 'MASKED');
    const ws = sheet(0);
    const last = FIRST_ROW + n - 1;
    for (let i = 0; i < n; i++) {
      const cell = ws[`I${FIRST_ROW + i}`] as XLSX.CellObject;
      const token = lock.inventory!.claimants[i].token;
      expect(cell.f).toBe(`SUM(F${FIRST_ROW + i}:H${FIRST_ROW + i})`);
      expect(Math.round(Number(cell.v) * 100)).toBe(lock.compensation!.byClaimant[token].totalKobo);
    }
    for (const col of ['F', 'G', 'H', 'I']) expect((ws[`${col}${last + 1}`] as XLSX.CellObject).f).toBe(`SUM(${col}${FIRST_ROW}:${col}${last})`);
    expect(Math.round(Number((ws[`I${last + 1}`] as XLSX.CellObject).v) * 100)).toBe(lock.compensation!.grandTotalKobo);
  });

  it('every formula evaluates to its stored value, as a Naira number', async () => {
    const { wb } = await run(SITE, 'MASKED');
    let formulas = 0;
    for (const ws of Object.values(wb.Sheets))
      for (const [ref, value] of Object.entries(ws)) {
        const cell = value as XLSX.CellObject;
        if (ref.startsWith('!') || !cell.f) continue;
        formulas++;
        expect(cell.t).toBe('n');
        expect(cell.z).toBe('₦#,##0.00');
        expect(evaluate(ws, cell.f)).toBe(Math.round(Number(cell.v) * 100));
      }
    expect(formulas).toBe(3 + 4 + 1 + 1);
  });

  it('sheet totals equal compensation.ts', async () => {
    const { sheet, lock } = await run(SITE, 'MASKED');
    const { lines } = lock.compensation!;
    const of = (f: (c: string) => boolean) => lines.filter((l) => f(l.category)).reduce((s, l) => s + l.amountKobo, 0);
    const b = lines.filter((l) => l.category === 'BUILDING').length;
    const total = (ws: XLSX.WorkSheet, col: string, rows: number) => Math.round(Number((ws[`${col}${FIRST_ROW + rows}`] as XLSX.CellObject).v) * 100);
    expect(total(sheet(1), 'L', b)).toBe(of((c) => c === 'BUILDING'));
    expect(total(sheet(2), 'I', lines.length - b)).toBe(of((c) => c !== 'BUILDING'));
    expect((sheet(0).E6 as XLSX.CellObject).z).toBe('#,##0');
    expect((sheet(1).K6 as XLSX.CellObject).v).toBe(85_000);
    expect((sheet(1).L6 as XLSX.CellObject).v).toBe(11_245_500);
  });

  it('masked view holds tokens and no real value anywhere in the file', async () => {
    const { wb, sheet, lock, bytes } = await run(SITE, 'MASKED');
    expect((sheet(0).B6 as XLSX.CellObject).v).toBe('[CLAIMANT_01]');
    const cells = JSON.stringify(wb.Sheets);
    const xml = Object.values((XLSX.read(bytes, { bookFiles: true }) as unknown as { files: unknown }).files as Record<string, { content?: Uint8Array | string }>)
      .map((f) => (typeof f.content === 'string' ? f.content : new TextDecoder().decode(f.content)))
      .join('\n');
    expect(xml).toContain('CLAIMANT_01');
    for (const s of [...SITE_SECRETS, ...lock.vault.entities.map((x) => x.value)]) {
      expect(cells, s).not.toContain(s);
      expect(xml, s).not.toContain(s);
    }
  });

  it('real view restores names, plots, beacons and GPS on this device', async () => {
    const { sheet } = await run(SITE, 'REAL');
    expect(['B6', 'C6', 'D6'].map((r) => (sheet(0)[r] as XLSX.CellObject).v)).toEqual(['Emeka Okafor', 'Plot 45, SC/1234, SC/1235', '6.45123, 3.39456']);
    expect((sheet(1).B6 as XLSX.CellObject).v).toBe('Emeka Okafor');
  });

  it('writes a hostile name as text, never a formula', async () => {
    const { sheet } = await run({ claimants: [{ ...SITE.claimants[0], name: '=HYPERLINK("http://x.example","a")' }] }, 'REAL');
    const cell = sheet(0).B6 as XLSX.CellObject;
    expect(cell.f).toBeUndefined();
    expect(cell.t).toBe('s');
  });

  it('says when items were left out, and is quiet when none were', async () => {
    const note = (ws: XLSX.WorkSheet) => JSON.stringify(ws).match(/Not yet valued: \d+ item/)?.[0];
    expect(note((await run(SITE, 'MASKED')).sheet(0))).toBe('Not yet valued: 3 item');
    expect(note((await run({ claimants: [{ ...SITE.claimants[0], notes: '' }] }, 'MASKED')).sheet(0))).toBeUndefined();
  });

  it('copes with no claimants, and refuses before a lock', async () => {
    const { sheet } = await run({ claimants: [] }, 'MASKED');
    expect((sheet(0).I6 as XLSX.CellObject).v).toBe(0);
    const e = createEngine({ store: memoryStore(), cloudAi: () => undefined });
    await expect(e.exportExcel({ view: 'REAL' })).rejects.toThrow('Lock');
  });

  it('names the file', () => {
    expect(excelFileName('REAL', new Date(2026, 10, 3))).toBe('LandVault_Draft_Schedule_real_2026-11-03.xlsx');
    expect(excelFileName('MASKED', new Date(2026, 10, 30))).toBe('LandVault_Draft_Schedule_masked_2026-11-30.xlsx');
  });
});
