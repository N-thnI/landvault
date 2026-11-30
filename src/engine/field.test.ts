import { describe, expect, it } from 'vitest';
import { SAMPLE_RATES } from '../data/sampleRates';
import { computeCompensation } from './compensation';
import type { MaskedText } from './contract';
import type { InventoryItem } from './legacyField';
import { isScanned, parseFile } from './fileParser';
import { parseNotes, SHORTHAND_TIPS } from './tasks/structureField';

const A = '[CLAIMANT_01]';
const B = '[CLAIMANT_02]';
const one = [{ token: A, beaconTokens: [] }];
const two = [...one, { token: B, beaconTokens: [] }];
const parse = (s: string, claimants = one) => parseNotes(s as MaskedText, claimants);
const item = (s: string) => parse(s).items.map(({ claimantToken: _c, kind: _k, ...rest }) => rest);

describe('parseNotes', () => {
  it.each([
    ['Cocoa: 40 mature', [{ name: 'Cocoa', count: 40, maturity: 'MATURE' }]],
    ['Oil palm 12 immature', [{ name: 'Oil palm', count: 12, maturity: 'IMMATURE' }]],
    ['- 1,200 cassava stands seedlings', [{ name: 'Cassava', count: 1200, maturity: 'SEEDLING' }]],
    ['Cocoa 40 mature, 12 seedlings', [{ name: 'Cocoa', count: 40, maturity: 'MATURE' }, { name: 'Cocoa', count: 12, maturity: 'SEEDLING' }]],
    ['Bungalow 120sqm', [{ name: 'Bungalow', areaSqm: 120 }]],
    ['Bungalow 3 bedroom 10m x 12m', [{ name: 'Bungalow', areaSqm: 120 }]],
    ['Borehole x1', [{ name: 'Borehole', count: 1 }]],
    ['Cassava 0.2ha mature', [{ name: 'Cassava', areaSqm: 2000, maturity: 'MATURE' }]],
    ['Plantain 30', [{ name: 'Plantain', count: 30 }]],
  ])('%s', (line, expected) => expect(item(line)).toEqual(expected));

  it.each(['Cocoa 40 or 45 mature', 'Cocoa about forty', 'old shrine by the stream', 'Cocoa 40 mature disputed', 'Cocoa 2.5 mature'])(
    'leaves "%s" for a person',
    (line) => expect(parse(line)).toMatchObject({ items: [], unparsedLines: [line] }),
  );

  it('assigns items to claimants by number or name', () => {
    const r = parse(`C1:\nCocoa 4 mature\nMrs. ${B}'s farm:\nCocoa 5 mature\nC1: Cocoa 6 mature`, two);
    expect(r.items.map((i) => [i.claimantToken, i.count])).toEqual([[A, 4], [B, 5], [A, 6]]);
  });

  it('never guesses an owner', () => {
    expect(parse('Cocoa 4 mature', two).items).toEqual([]);
    expect(parse('C1:\nC9:\nCocoa 4 mature', two).items).toEqual([]);
    expect(parse(`C1: ${B}: Cocoa 4 mature`, two).items).toEqual([]);
  });

  it('reads beacons and plot size', () => {
    const r = parse('Beacon [BEACON_01], [BEACON_02]\nPlot size 0.5 ha');
    expect(r.claimants[0]).toEqual({ token: A, beaconTokens: ['[BEACON_01]', '[BEACON_02]'], plotSizeHa: 0.5 });
    expect(r.unparsedLines).toEqual([]);
  });

  it('understands every example shown in the notepad tips', () => {
    for (const { example } of SHORTHAND_TIPS) {
      expect(parse(example.replace('SC/1234', '[BEACON_01]')).unparsedLines, example).toEqual([]);
    }
  });
});

describe('computeCompensation', () => {
  const run = (...items: Partial<InventoryItem>[]) =>
    computeCompensation({
      claimants: two,
      items: items.map((i) => ({ claimantToken: A, kind: 'TREE', name: 'Cocoa', ...i }) as InventoryItem),
      unparsedLines: [],
    });

  it.each([
    ['MATURE', 48_000_000],
    ['IMMATURE', 24_000_000],
    ['SEEDLING', 12_000_000],
  ] as const)('applies the %s factor', (maturity, kobo) => expect(run({ count: 40, maturity }).grandTotalKobo).toBe(kobo));

  it('values structures by area and by count', () => {
    expect(run({ kind: 'STRUCTURE', name: 'Bungalow', areaSqm: 120 }).grandTotalKobo).toBe(120 * 85_000 * 100);
    expect(run({ kind: 'STRUCTURE', name: 'Bungalow', areaSqm: 120, count: 2 }).grandTotalKobo).toBe(2 * 120 * 85_000 * 100);
    expect(run({ kind: 'STRUCTURE', name: 'Borehole', count: 1 }).grandTotalKobo).toBe(120_000_000);
  });

  it('does not guess missing maturity or quantity', () => {
    const r = run({ count: 30 }, { maturity: 'MATURE' }, { kind: 'STRUCTURE', name: 'Bungalow' });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ amountKobo: 0, factor: 0, description: 'Cocoa, maturity not recorded' });
  });

  it('totals per claimant in integer kobo', () => {
    const r = run({ count: 3, maturity: 'SEEDLING' }, { claimantToken: B, kind: 'CROP', name: 'Cassava', areaSqm: 33.33, maturity: 'IMMATURE' });
    expect(Object.values(r.totalsByClaimant).every(Number.isInteger)).toBe(true);
    expect(r.grandTotalKobo).toBe(r.totalsByClaimant[A] + r.totalsByClaimant[B]);
    expect(r.rateTableName).toBe(SAMPLE_RATES.name);
    expect(run().totalsByClaimant).toEqual({ [A]: 0, [B]: 0 });
  });
});

describe('fileParser', () => {
  it('reads text files and normalises line endings', async () => {
    const r = await parseFile(new File(['﻿a\r\nb'], 'Notes.TXT'));
    expect(r).toEqual({ fileName: 'Notes.TXT', kind: 'txt', text: 'a\nb', scanned: false });
  });
  it('rejects other types', async () => {
    await expect(parseFile(new File(['x'], 'x.png'))).rejects.toThrow('.pdf, .docx or .txt');
  });
  it('detects a missing text layer', () => {
    expect(isScanned(' \n ', 3)).toBe(true);
    expect(isScanned('word '.repeat(100), 2)).toBe(false);
  });
});
