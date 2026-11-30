import type { CellObject, WorkBook, WorkSheet } from 'xlsx';
import type { CompensationLine, CompensationResult, FieldInventory } from './contract';
import { LABELS } from './labels';

export const DRAFT_HEADER =
  'DRAFT — For Professional Review & Signature by a Registered Estate Surveyor & Valuer · SAMPLE RATES — Not an official statutory schedule';
export const SHEETS = ['Master Compensation Schedule', 'Buildings & Specs Inventory', 'Trees & Crops Inventory'] as const;
/** 1-based row of the first data row on every sheet. */
export const FIRST_ROW = 6;

const MONEY = '₦#,##0.00';
const numberFormat = (v: number) => (Number.isInteger(v) ? '#,##0' : '#,##0.####');
const naira = (kobo: number) => kobo / 100;

type Cell = CellObject;
// Always typed as text, so a name that starts with "=" can't become a formula.
const text = (v: string): Cell => ({ t: 's', v });
const int = (v: number): Cell => ({ t: 'n', v });
const qty = (v: number): Cell => ({ t: 'n', v, z: numberFormat(v) });
const money = (kobo: number): Cell => ({ t: 'n', v: naira(kobo), z: MONEY });
const formula = (f: string, kobo: number): Cell => ({ t: 'n', f, v: naira(kobo), z: MONEY });

export interface ExcelInput {
  inventory: FieldInventory;
  compensation: CompensationResult;
  /** Items not valued yet, noted under the total. */
  leftOut: number;
  /** Turns a token into what the sheet shows: itself, or the real value. */
  show: (token: string) => string;
}

type Xlsx = typeof import('xlsx');

const letter = (column: number) => String.fromCharCode(65 + column);

function sheet(xlsx: Xlsx, title: string, headings: string[], rows: Cell[][], widths: number[], footer: Cell[][]): WorkSheet {
  const all: (Cell | null)[][] = [[text(DRAFT_HEADER)], [text(title)], [], [], headings.map(text), ...rows, ...footer];
  const ws: WorkSheet = {};
  all.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell) ws[`${letter(c)}${r + 1}`] = cell;
    }),
  );
  ws['!ref'] = `A1:${letter(headings.length - 1)}${all.length}`;
  ws['!cols'] = widths.map((wch) => ({ wch }));
  ws['!merges'] = [0, 1].map((r) => xlsx.utils.decode_range(`A${r + 1}:${letter(headings.length - 1)}${r + 1}`));
  return ws;
}

/** A total row under `count` data rows. The range follows the actual number of rows. */
function total(count: number, label: number, columns: { column: number; kobo: number }[]): Cell[] {
  const row: Cell[] = [];
  row[label] = text('TOTAL');
  for (const { column, kobo } of columns) {
    const l = letter(column);
    row[column] = count > 0 ? formula(`SUM(${l}${FIRST_ROW}:${l}${FIRST_ROW + count - 1})`, kobo) : money(0);
  }
  return row;
}

const sum = (lines: CompensationLine[]) => lines.reduce((s, l) => s + l.amountKobo, 0);

export function buildWorkbook(xlsx: Xlsx, { inventory, compensation, leftOut, show }: ExcelInput): WorkBook {
  const { claimants } = inventory;
  const name = (token: string) => show(token);
  const linesOf = (token: string, category: CompensationLine['category']) =>
    compensation.lines.filter((l) => l.claimantToken === token && l.category === category);

  const master = claimants.map((c, i): Cell[] => {
    const t = compensation.byClaimant[c.token];
    const row = FIRST_ROW + i;
    return [
      int(i + 1),
      text(name(c.token)),
      text([c.plotToken, ...c.beaconTokens].flatMap((x) => (x ? [show(x)] : [])).join(', ')),
      text(c.gpsToken ? show(c.gpsToken) : ''),
      c.landAreaSqm === undefined ? text('') : qty(c.landAreaSqm),
      money(t.buildingsKobo),
      money(t.treesKobo),
      money(t.cropsKobo),
      formula(`SUM(F${row}:H${row})`, t.totalKobo),
    ];
  });
  const totals = Object.values(compensation.byClaimant);
  const masterFooter: Cell[][] = [
    total(master.length, 1, [
      { column: 5, kobo: totals.reduce((s, t) => s + t.buildingsKobo, 0) },
      { column: 6, kobo: totals.reduce((s, t) => s + t.treesKobo, 0) },
      { column: 7, kobo: totals.reduce((s, t) => s + t.cropsKobo, 0) },
      { column: 8, kobo: compensation.grandTotalKobo },
    ]),
    ...(leftOut > 0 ? [[text(''), text(`Not yet valued: ${leftOut} item(s) need review. See the checklist in LandVault.`)]] : []),
  ];

  const buildings: Cell[][] = [];
  const plants: Cell[][] = [];
  for (const c of claimants) {
    const structures = linesOf(c.token, 'BUILDING');
    c.buildings.forEach((b, i) => {
      const line = structures[i];
      buildings.push([
        int(buildings.length + 1),
        text(name(c.token)),
        text(LABELS.buildingType[b.buildingType]),
        qty(b.floorAreaSqm),
        text(LABELS.wall[b.wall]),
        text(LABELS.roof[b.roof]),
        text(LABELS.ceiling[b.ceiling]),
        text(LABELS.floor[b.floor]),
        text(LABELS.openings[b.openings]),
        text(LABELS.condition[b.condition]),
        money(line.unitRateKobo),
        money(line.amountKobo),
        { t: 'n', v: line.factor },
      ]);
    });
    const plant = (category: string, label: string, line: CompensationLine, maturity: string) =>
      plants.push([
        int(plants.length + 1),
        text(name(c.token)),
        text(category),
        text(label),
        qty(line.quantity),
        text(line.unit === 'HECTARES' ? 'Hectares' : 'Stands'),
        text(maturity),
        money(line.unitRateKobo),
        money(line.amountKobo),
        { t: 'n', v: line.factor },
      ]);
    const trees = linesOf(c.token, 'TREE');
    c.trees.forEach((t, i) => plant('Economic Tree', LABELS.tree[t.species], trees[i], LABELS.maturity[t.maturity]));
    const crops = linesOf(c.token, 'CROP');
    c.crops.forEach((k, i) => plant('Economic Crop', LABELS.crop[k.crop], crops[i], LABELS.maturity[k.maturity]));
  }
  const buildingLines = compensation.lines.filter((l) => l.category === 'BUILDING');
  const plantLines = compensation.lines.filter((l) => l.category !== 'BUILDING');

  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(
    wb,
    sheet(
      xlsx,
      'Draft compensation valuation schedule (unexhausted improvements)',
      ['S/N', 'Claimant', 'Plot / Beacon Ref', 'GPS Coordinates', 'Land Area (sqm)', 'Buildings (₦)', 'Economic Trees (₦)', 'Economic Crops (₦)', 'Total Compensation (₦)'],
      master,
      [6, 28, 34, 28, 16, 20, 20, 20, 24],
      masterFooter,
    ),
    SHEETS[0],
  );
  xlsx.utils.book_append_sheet(
    wb,
    sheet(
      xlsx,
      'Assessed value = floor area × sample rate × factor (specs × condition)',
      ['S/N', 'Claimant', 'Building Type', 'Floor Area (sqm)', 'Wall', 'Roof', 'Ceiling', 'Floor', 'Doors & Windows', 'Condition', 'Sample Rate (₦/sqm)', 'Assessed Value (₦)', 'Factor'],
      buildings,
      [6, 28, 26, 16, 22, 22, 18, 20, 34, 12, 20, 22, 14],
      [total(buildings.length, 1, [{ column: 11, kobo: sum(buildingLines) }])],
    ),
    SHEETS[1],
  );
  xlsx.utils.book_append_sheet(
    wb,
    sheet(
      xlsx,
      'Assessed value = quantity × unit rate × factor (maturity)',
      ['S/N', 'Claimant', 'Category', 'Species / Crop', 'Quantity', 'Unit', 'Maturity', 'Unit Rate (₦)', 'Assessed Value (₦)', 'Factor'],
      plants,
      [6, 28, 16, 26, 12, 12, 12, 18, 22, 10],
      [total(plants.length, 1, [{ column: 8, kobo: sum(plantLines) }])],
    ),
    SHEETS[2],
  );
  return wb;
}

export function excelFileName(view: 'REAL' | 'MASKED', date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `LandVault_Draft_Schedule_${view.toLowerCase()}_${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.xlsx`;
}

/** Built in the browser. Nothing is uploaded or synced. */
export async function exportWorkbook(input: ExcelInput): Promise<Blob> {
  const xlsx = await import('xlsx');
  const bytes = xlsx.write(buildWorkbook(xlsx, input), { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
