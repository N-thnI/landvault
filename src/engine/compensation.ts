import { SAMPLE_RATES, type RateTable } from '../data/sampleRates';
import type { Building, CompensationLine, CompensationResult, FieldInventory } from './contract';
import { LABELS } from './labels';

/** quantity × rate × factors, rounded half up to the nearest kobo once, at the end. */
export function amountKobo(quantity: number, unitRateKobo: number, factors: number[]): number {
  // Whole ten-thousandths of a unit and whole hundredths per factor keep this exact.
  let product = BigInt(Math.round(quantity * 10_000)) * BigInt(unitRateKobo);
  let scale = 10_000n;
  for (const f of factors) {
    product *= BigInt(Math.round(f * 100));
    scale *= 100n;
  }
  return Number((product * 2n + scale) / (scale * 2n));
}

/** The combined multiplier, for display. */
const combined = (factors: number[]) => Number(factors.reduce((a, b) => a * b, 1).toFixed(12));

export function buildingFactors(b: Building, table: RateTable = SAMPLE_RATES): number[] {
  const r = table.building;
  return [r.wall[b.wall], r.roof[b.roof], r.ceiling[b.ceiling], r.floor[b.floor], r.openings[b.openings], r.condition[b.condition]];
}

/** Pure arithmetic in integer kobo. No AI. */
export function computeCompensation(inventory: FieldInventory, table: RateTable = SAMPLE_RATES): CompensationResult {
  const lines: CompensationLine[] = [];
  const byClaimant: CompensationResult['byClaimant'] = {};
  for (const c of inventory.claimants) {
    const totals = (byClaimant[c.token] ??= { buildingsKobo: 0, treesKobo: 0, cropsKobo: 0, totalKobo: 0 });
    const add = (
      bucket: 'buildingsKobo' | 'treesKobo' | 'cropsKobo',
      line: Pick<CompensationLine, 'category' | 'description' | 'quantity' | 'unit' | 'unitRateKobo'>,
      factors: number[],
    ) => {
      const amount = amountKobo(line.quantity, line.unitRateKobo, factors);
      lines.push({ claimantToken: c.token, ...line, factor: combined(factors), amountKobo: amount });
      totals[bucket] += amount;
      totals.totalKobo += amount;
    };
    for (const b of c.buildings) {
      const specs = [
        LABELS.wall[b.wall],
        LABELS.roof[b.roof],
        LABELS.ceiling[b.ceiling],
        LABELS.floor[b.floor],
        LABELS.openings[b.openings],
        LABELS.condition[b.condition],
      ];
      const description = [`${LABELS.buildingType[b.buildingType]} ${b.floorAreaSqm} sqm`, ...specs].join(' · ');
      const unitRateKobo = table.building.baseRatePerSqm[b.buildingType];
      add('buildingsKobo', { category: 'BUILDING', description, quantity: b.floorAreaSqm, unit: 'SQM', unitRateKobo }, buildingFactors(b, table));
    }
    for (const t of c.trees) {
      const description = `${LABELS.tree[t.species]} · ${LABELS.maturity[t.maturity]}`;
      const unitRateKobo = table.treePerStand[t.species];
      add('treesKobo', { category: 'TREE', description, quantity: t.count, unit: 'STANDS', unitRateKobo }, [table.maturity[t.maturity]]);
    }
    for (const k of c.crops) {
      const description = `${LABELS.crop[k.crop]} · ${LABELS.maturity[k.maturity]}`;
      const unitRateKobo = (k.unit === 'HECTARES' ? table.cropPerHectare : table.cropPerStand)[k.crop];
      add('cropsKobo', { category: 'CROP', description, quantity: k.quantity, unit: k.unit, unitRateKobo }, [table.maturity[k.maturity]]);
    }
  }
  const totals = Object.entries(byClaimant);
  return {
    lines,
    byClaimant,
    totalsByClaimant: Object.fromEntries(totals.map(([token, t]) => [token, t.totalKobo])),
    grandTotalKobo: totals.reduce((sum, [, t]) => sum + t.totalKobo, 0),
    rateTableName: table.name,
  };
}
