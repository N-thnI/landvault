import { SAMPLE_RATES, type RateTable } from '../data/sampleRates';
import type { CompensationLine, CompensationResult, FieldInventory } from './contract';

const MATURITY_LABEL = { SEEDLING: 'seedling', IMMATURE: 'immature', MATURE: 'mature' } as const;

/** Pure arithmetic in integer kobo. No AI. */
export function computeCompensation(inventory: FieldInventory, table: RateTable = SAMPLE_RATES): CompensationResult {
  const lines: CompensationLine[] = [];
  const totalsByClaimant: Record<string, number> = Object.fromEntries(inventory.claimants.map((c) => [c.token, 0]));
  for (const item of inventory.items) {
    const rate = table.rates.find((r) => r.name.toLowerCase() === item.name.toLowerCase());
    if (!rate) continue;
    const plant = rate.kind !== 'STRUCTURE';
    const byArea = item.areaSqm !== undefined && rate.perSqmKobo !== undefined;
    const unitRateKobo = byArea ? rate.perSqmKobo : rate.perUnitKobo;
    const quantity = byArea ? item.areaSqm! * (plant ? 1 : (item.count ?? 1)) : item.count;
    if (unitRateKobo === undefined || quantity === undefined) continue;
    // Unrecorded maturity is never guessed: it is worth zero until someone records it.
    const percent = !plant ? 100 : item.maturity ? table.maturityPercent[item.maturity] : 0;
    const detail = !plant ? '' : `, ${item.maturity ? MATURITY_LABEL[item.maturity] : 'maturity not recorded'}`;
    // Whole hundredths of a unit keep the arithmetic in integers.
    const amountKobo = Math.round((Math.round(quantity * 100) * unitRateKobo * percent) / 10_000);
    lines.push({
      claimantToken: item.claimantToken,
      description: `${rate.name}${detail}${byArea ? ' (sqm)' : ''}`,
      quantity,
      unitRateKobo,
      factor: percent / 100,
      amountKobo,
    });
    totalsByClaimant[item.claimantToken] = (totalsByClaimant[item.claimantToken] ?? 0) + amountKobo;
  }
  return {
    lines,
    totalsByClaimant,
    grandTotalKobo: Object.values(totalsByClaimant).reduce((a, b) => a + b, 0),
    rateTableName: table.name,
  };
}
