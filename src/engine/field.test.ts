import { describe, expect, it } from 'vitest';
import { SAMPLE_RATES as R } from '../data/sampleRates';
import { amountKobo, buildingFactors, computeCompensation } from './compensation';
import type { Building, EconomicCrop, EconomicTree, FieldInventory } from './contract';
import { isScanned, parseFile } from './fileParser';
import { compensationResult, fieldInventory } from './schemas';
import { acceptRewrite, parseNotes, SHORTHAND_TIPS } from './shorthand';
import { fieldChecklist } from './tasks/checklist';

const A = '[CLAIMANT_01]';
const B = '[CLAIMANT_02]';
const bungalow: Building = {
  id: 'b', buildingType: 'BUNGALOW', floorAreaSqm: 120, wall: 'SANDCRETE_PLASTERED', roof: 'LONG_SPAN_ALUMINIUM',
  ceiling: 'PVC', floor: 'TILES', openings: 'STEEL_AND_ALUMINIUM', condition: 'GOOD',
};
const tree = (t: Partial<EconomicTree> = {}): EconomicTree => ({ id: 't', species: 'COCOA', count: 40, maturity: 'MATURE', ...t });
const crop = (c: Partial<EconomicCrop> = {}): EconomicCrop => ({ id: 'c', crop: 'CASSAVA', quantity: 0.5, unit: 'HECTARES', maturity: 'MATURE', ...c });
type Claimant = FieldInventory['claimants'][number];
const claimant = (c: Partial<Claimant> = {}): Claimant => ({ token: A, beaconTokens: [], buildings: [], trees: [], crops: [], ...c });
const inv = (...claimants: Claimant[]): FieldInventory => ({ claimants, unparsedLines: [] });
const noId = (rows: { id: string }[]) => rows.map(({ id: _id, ...rest }) => rest);

describe('parseNotes', () => {
  it('reads the example line from the brief', () => {
    const r = parseNotes(
      'Bungalow 120sqm, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition; 45 mature oil palm, 20 immature cocoa, 0.5ha mature cassava',
    );
    const { id: _id, ...expected } = bungalow;
    expect(noId(r.buildings)).toEqual([expected]);
    expect(noId(r.trees)).toEqual([
      { species: 'OIL_PALM', count: 45, maturity: 'MATURE' },
      { species: 'COCOA', count: 20, maturity: 'IMMATURE' },
    ]);
    expect(noId(r.crops)).toEqual([{ crop: 'CASSAVA', quantity: 0.5, unit: 'HECTARES', maturity: 'MATURE' }]);
    expect(r.unparsed).toEqual([]);
  });

  it('accepts commas throughout', () => {
    const r = parseNotes('Bungalow 120sqm, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition, 45 mature oil palm');
    expect([r.buildings.length, r.trees.length, r.unparsed]).toEqual([1, 1, []]);
  });

  it.each([
    ['Cocoa: 40 mature, 12 seedlings', [['COCOA', 40, 'MATURE'], ['COCOA', 12, 'SEEDLING']]],
    ['1,200 mature plantain and 30 young mangoes', [['PLANTAIN_BANANA', 1200, 'MATURE'], ['MANGO', 30, 'IMMATURE']]],
    ['- 3 mature iroko trees.', [['TIMBER', 3, 'MATURE']]],
    ['Kola nut x 6 mature', [['KOLANUT', 6, 'MATURE']]],
    ['rubber 9 imm', [['RUBBER', 9, 'IMMATURE']]],
    ['orange 4 fruiting', [['CITRUS', 4, 'MATURE']]],
  ])('%s', (line, expected) => {
    const r = parseNotes(line);
    expect(r.unparsed).toEqual([]);
    expect(r.trees.map((t) => [t.species, t.count, t.maturity])).toEqual(expected);
  });

  it.each([
    ['2000sqm mature cassava', ['CASSAVA', 0.2, 'HECTARES']],
    ['cocoyam 300 heaps mature', ['COCOYAM', 300, 'STANDS']],
    ['Yam 200 stands mature', ['YAM', 200, 'STANDS']],
    ['0.25 ha immature rice', ['RICE', 0.25, 'HECTARES']],
    ['pepper 0.1ha mature', ['VEGETABLES_PEPPER', 0.1, 'HECTARES']],
  ])('%s', (line, expected) => {
    expect(parseNotes(line).crops.map((c) => [c.crop, c.quantity, c.unit])).toEqual([expected]);
  });

  it.each([
    ['Duplex 200sqm, unplastered sandcrete, concrete slab, POP, terrazzo, flush doors and louvres, fair', ['DUPLEX_STOREY', 'SANDCRETE_UNPLASTERED', 'CONCRETE_SLAB', 'POP', 'TERRAZZO', 'FLUSH_WOOD_AND_LOUVRES', 'FAIR']],
    ['Farm store 5m x 4m, zinc wall, zinc roof, open rafters, earth floor, timber shutters, dilapidated', ['FARM_STORE', 'TIMBER_ZINC', 'CORRUGATED_ZINC', 'NONE', 'BARE_EARTH', 'TIMBER_SHUTTERS', 'DILAPIDATED']],
    ['Shop 20 m², sandcrete block wall plastered, asbestos roof, asbestos ceiling, cement screed, steel doors and aluminium windows, good condition', ['SHOP_STALL', 'SANDCRETE_PLASTERED', 'ASBESTOS', 'ASBESTOS', 'CEMENT_SCREED', 'STEEL_AND_ALUMINIUM', 'GOOD']],
    ['Perimeter fence 60sqm, mud wall, corrugated zinc, plywood ceiling, tiles, louvres, fair condition', ['FENCE_GATEHOUSE', 'MUD_ADOBE', 'CORRUGATED_ZINC', 'PLYWOOD', 'TILES', 'FLUSH_WOOD_AND_LOUVRES', 'FAIR']],
  ])('%s', (line, expected) => {
    const r = parseNotes(line);
    expect(r.unparsed).toEqual([]);
    const [b] = r.buildings;
    expect([b.buildingType, b.wall, b.roof, b.ceiling, b.floor, b.openings, b.condition]).toEqual(expected);
  });

  it.each([
    'Bungalow 120sqm',
    'Bungalow, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition',
    'Bungalow 120sqm, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, not good condition',
    'Bungalow 120sqm, plastered sandcrete wall, mud wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition',
    'Bungalow 120sqm, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition, under construction',
    'cocoa 40',
    'no mature cocoa 40',
    'cocoa 40 not mature',
    'cocoa 40 or 45 mature',
    'cocoa 40 mature, disputed',
    'cocoa 0.5ha mature',
    'cocoa 2.5 mature',
    'cocoa 0 mature',
    'cocoa and mango 40 mature',
    'Borehole x1',
    '45 mature cocoa near [ADDRESS_01]',
  ])('leaves "%s" for a person', (line) => {
    expect(parseNotes(line)).toMatchObject({ trees: [], crops: [], buildings: [], unparsed: [line] });
  });

  it('reads beacons and land area', () => {
    expect(parseNotes('Beacon [BEACON_01], [BEACON_02]\nLand area 0.08 ha')).toMatchObject({ beaconTokens: ['[BEACON_01]', '[BEACON_02]'], landAreaSqm: 800, unparsed: [] });
  });

  it('understands every notepad tip', () => {
    for (const tip of SHORTHAND_TIPS) expect(parseNotes(tip.replace('SC/1234', '[BEACON_01]')).unparsed, tip).toEqual([]);
  });
});

describe('acceptRewrite', () => {
  it('accepts a faithful tidy-up', () => {
    expect(acceptRewrite('cocoa wey don mature reach 40', '40 mature cocoa')?.trees).toMatchObject([{ species: 'COCOA', count: 40 }]);
  });
  it.each([
    ['changed number', 'cocoa wey don mature reach 40', '400 mature cocoa'],
    ['changed plant', 'cocoa wey don mature reach 40', '40 mature mango'],
    ['invented maturity', 'cocoa reach 40', '40 mature cocoa'],
    ['changed unit', 'cassava wey don mature 5 stands', '5ha mature cassava'],
    ['dropped doubt', 'cocoa mature 40 but disputed', '40 mature cocoa'],
    ['dropped negative', 'not up to 40 mature cocoa', '40 mature cocoa'],
    ['someone else named', 'mature cocoa 40 of [CLAIMANT_02]', '40 mature cocoa'],
    ['swapped numbers', 'mature cocoa 40 then mature mango 5 dey', '5 mature cocoa, 40 mature mango'],
    ['building', 'shop with 40 mature cocoa dey', '40 mature cocoa'],
  ])('rejects: %s', (_n, source, rewrite) => expect(acceptRewrite(source, rewrite)).toBeUndefined());
});

describe('computeCompensation', () => {
  it('values a building by area, specs and condition', () => {
    const r = computeCompensation(inv(claimant({ buildings: [bungalow] })));
    // 120 × ₦85,000 × 1 × 1 × 1 × 1.05 × 1.05 × 1
    expect(r.lines).toEqual([
      {
        claimantToken: A, category: 'BUILDING', quantity: 120, unit: 'SQM', unitRateKobo: 8_500_000, factor: 1.1025, amountKobo: 1_124_550_000,
        description: 'Bungalow 120 sqm · Plastered sandcrete · Long-span aluminium · PVC ceiling · Tiled floor · Steel doors and aluminium windows · Good',
      },
    ]);
  });

  it.each([['GOOD', 1_124_550_000], ['FAIR', 843_412_500], ['DILAPIDATED', 506_047_500]] as const)('condition %s', (condition, kobo) =>
    expect(computeCompensation(inv(claimant({ buildings: [{ ...bungalow, condition }] }))).grandTotalKobo).toBe(kobo));

  it.each([['SEEDLING', 12_000_000], ['IMMATURE', 28_800_000], ['MATURE', 48_000_000]] as const)('tree maturity %s', (maturity, kobo) =>
    expect(computeCompensation(inv(claimant({ trees: [tree({ maturity })] }))).grandTotalKobo).toBe(kobo));

  it.each([
    [crop(), 75_000_000],
    [crop({ maturity: 'IMMATURE' }), 45_000_000],
    [crop({ quantity: 300, unit: 'STANDS' }), 15_000_000],
    [crop({ quantity: 300, unit: 'STANDS', maturity: 'SEEDLING' }), 3_750_000],
  ])('crop %#', (c, kobo) => expect(computeCompensation(inv(claimant({ crops: [c] }))).grandTotalKobo).toBe(kobo));

  it('has a rate for every type, species, crop and spec', () => {
    const numbers = (o: object): number[] => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : numbers(v as object)));
    const { name, ...tables } = R;
    const all = numbers(tables);
    expect(all).toHaveLength(5 + 4 + 4 + 5 + 4 + 3 + 3 + 8 + 6 + 6 + 3 + 8 + 6);
    expect(all.every((n) => n > 0 && Number.isInteger(Math.round(n * 100 * 1e6) / 1e6))).toBe(true);
    expect(name).toBe('SAMPLE RATES — Not an official statutory schedule');
  });

  it('rounds once, half up, with no floating-point drift', () => {
    expect(amountKobo(1, 1, [0.5])).toBe(1);
    expect(amountKobo(1, 1, [0.49])).toBe(0);
    expect(amountKobo(1, 3, [0.5, 0.5])).toBe(1); // 0.75, not round(round(1.5) × 0.5)
    expect(amountKobo(1, 1, [0.7, 0.7])).toBe(0); // 0.49
    expect(amountKobo(1.005, 1000, [1])).toBe(1005);
    expect(amountKobo(1e8, 1e8, [])).toBe(1e16);
  });

  it('breaks totals down by claimant and agrees with the lines', () => {
    const r = computeCompensation(
      inv(claimant({ buildings: [{ ...bungalow, floorAreaSqm: 33.33, wall: 'MUD_ADOBE', condition: 'FAIR' }], trees: [tree()], crops: [crop()] }), claimant({ token: B })),
    );
    const of = (cat: string) => r.lines.filter((l) => l.category === cat).reduce((s, l) => s + l.amountKobo, 0);
    expect(r.byClaimant[A]).toEqual({ buildingsKobo: of('BUILDING'), treesKobo: of('TREE'), cropsKobo: of('CROP'), totalKobo: r.grandTotalKobo });
    expect(r.byClaimant[B]).toEqual({ buildingsKobo: 0, treesKobo: 0, cropsKobo: 0, totalKobo: 0 });
    expect(r.totalsByClaimant).toEqual({ [A]: r.grandTotalKobo, [B]: 0 });
    expect(compensationResult.safeParse(r).success).toBe(true);
    expect(buildingFactors(bungalow)).toEqual([1, 1, 1, 1.05, 1.05, 1]);
  });

  it('copes with no claimants', () => expect(computeCompensation(inv())).toMatchObject({ lines: [], byClaimant: {}, grandTotalKobo: 0 }));
});

describe('fieldChecklist', () => {
  const ids = (c: Claimant, unparsed: string[] = [], rejected = { buildings: 0, trees: 0, crops: 0 }) =>
    fieldChecklist({ claimants: [c], unparsedLines: unparsed.map((line) => ({ claimantToken: A, line })) }, new Map([[A, { phone: true, rejected, conflictingArea: false, repeated: 0 }]]), false, 0);
  const complete = claimant({ beaconTokens: ['[BEACON_01]'], gpsToken: '[GPS_01]', landAreaSqm: 10_000, trees: [tree()] });

  it('is quiet when nothing is missing', () => expect(ids(complete)).toEqual([]));

  it('flags 45 mature cocoa on 0.08 ha', () => {
    expect(ids({ ...complete, landAreaSqm: 800, trees: [tree({ count: 45 })] })).toEqual([
      {
        id: `density-COCOA-${A}`, severity: 'warning', claimantToken: A,
        label: `${A}: 45 cocoa stands on 0.08 ha is 563 per ha, above the sample maximum of 500. Recount or check the area.`,
      },
    ]);
  });

  it('is strictly above the maximum, and adds rows of one species', () => {
    expect(ids({ ...complete, trees: [tree({ count: 500 })] })).toEqual([]);
    expect(ids({ ...complete, trees: [tree({ count: 300 }), tree({ count: 201, maturity: 'SEEDLING' })] })).toHaveLength(1);
  });

  it('checks crops sold by stands but not by hectare', () => {
    expect(ids({ ...complete, crops: [crop({ quantity: 12_001, unit: 'STANDS' })] }).map((i) => i.id)).toEqual([`density-CASSAVA-${A}`]);
    expect(ids({ ...complete, crops: [crop({ quantity: 50 })] })).toEqual([]);
  });

  it('flags a missing beacon, land area and building specs', () => {
    const found = ids({ ...complete, beaconTokens: [], landAreaSqm: undefined }, ['Bungalow 120sqm'], { buildings: 1, trees: 0, crops: 0 });
    expect(found.map((i) => i.id)).toEqual([`beacon-${A}`, `area-${A}`, `specs-${A}`, `unparsed-${A}`]);
    expect(found[2].label).toContain('2 building(s)');
    expect(found.every((i) => i.claimantToken === A)).toBe(true);
  });
});

it('validates an inventory', () => {
  expect(fieldInventory.safeParse(inv(claimant({ buildings: [bungalow], trees: [tree()], crops: [crop()] }))).success).toBe(true);
  expect(fieldInventory.safeParse(inv(claimant({ trees: [tree({ count: 1.5 })] }))).success).toBe(false);
  expect(fieldInventory.safeParse(inv(claimant({ crops: [crop({ quantity: 1.5, unit: 'STANDS' })] }))).success).toBe(false);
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
