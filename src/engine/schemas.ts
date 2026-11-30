import { z } from 'zod';
import type { Building, CompensationResult, EconomicCrop, EconomicTree, FieldInventory, LandUse } from './contract';

export const detectedEntities = z.object({
  entities: z.array(z.object({ value: z.string(), type: z.enum(['PERSON', 'COMPANY', 'ADDRESS', 'OTHER']) })),
});

export const clauseSummaries = z.object({
  clauses: z.array(z.object({ id: z.string(), summary: z.string() })),
});

export const rewrittenLines = z.object({
  lines: z.array(z.object({ line: z.number().int(), text: z.string() })),
});

// ---- Field data. Each schema is checked against the contract type at compile time. ----

const id = z.string();
const quantity = z.number().positive().max(1e8);
const maturity = z.enum(['SEEDLING', 'IMMATURE', 'MATURE']);

export const landArea = z.number().positive().max(1e10);
export const landUse: z.ZodType<LandUse> = z.enum(['AGRICULTURAL', 'RESIDENTIAL', 'COMMERCIAL', 'MIXED']);

export const building: z.ZodType<Building> = z.object({
  id,
  buildingType: z.enum(['BUNGALOW', 'DUPLEX_STOREY', 'SHOP_STALL', 'FENCE_GATEHOUSE', 'FARM_STORE']),
  floorAreaSqm: quantity,
  wall: z.enum(['SANDCRETE_PLASTERED', 'SANDCRETE_UNPLASTERED', 'MUD_ADOBE', 'TIMBER_ZINC']),
  roof: z.enum(['LONG_SPAN_ALUMINIUM', 'CORRUGATED_ZINC', 'ASBESTOS', 'CONCRETE_SLAB']),
  ceiling: z.enum(['POP', 'PVC', 'ASBESTOS', 'PLYWOOD', 'NONE']),
  floor: z.enum(['TILES', 'TERRAZZO', 'CEMENT_SCREED', 'BARE_EARTH']),
  openings: z.enum(['STEEL_AND_ALUMINIUM', 'FLUSH_WOOD_AND_LOUVRES', 'TIMBER_SHUTTERS']),
  condition: z.enum(['GOOD', 'FAIR', 'DILAPIDATED']),
});

export const tree: z.ZodType<EconomicTree> = z.object({
  id,
  species: z.enum(['OIL_PALM', 'COCOA', 'RUBBER', 'MANGO', 'CITRUS', 'KOLANUT', 'TIMBER', 'PLANTAIN_BANANA']),
  count: quantity.int(),
  maturity,
});

export const crop: z.ZodType<EconomicCrop> = z
  .object({
    id,
    crop: z.enum(['CASSAVA', 'YAM', 'MAIZE', 'RICE', 'COCOYAM', 'VEGETABLES_PEPPER']),
    quantity,
    unit: z.enum(['HECTARES', 'STANDS']),
    maturity,
  })
  .refine((c) => c.unit === 'HECTARES' || Number.isInteger(c.quantity));

export const fieldInventory: z.ZodType<FieldInventory> = z.object({
  claimants: z.array(
    z.object({
      token: z.string(),
      landAreaSqm: landArea.optional(),
      landUse: landUse.optional(),
      plotToken: z.string().optional(),
      gpsToken: z.string().optional(),
      beaconTokens: z.array(z.string()),
      buildings: z.array(building),
      trees: z.array(tree),
      crops: z.array(crop),
    }),
  ),
  unparsedLines: z.array(z.object({ claimantToken: z.string(), line: z.string() })),
});

const kobo = z.number().int().nonnegative();

export const compensationResult: z.ZodType<CompensationResult> = z.object({
  lines: z.array(
    z.object({
      claimantToken: z.string(),
      category: z.enum(['BUILDING', 'TREE', 'CROP']),
      description: z.string(),
      quantity: z.number().positive(),
      unit: z.enum(['SQM', 'STANDS', 'HECTARES']),
      unitRateKobo: kobo,
      factor: z.number().positive(),
      amountKobo: kobo,
    }),
  ),
  byClaimant: z.record(z.string(), z.object({ buildingsKobo: kobo, treesKobo: kobo, cropsKobo: kobo, totalKobo: kobo })),
  totalsByClaimant: z.record(z.string(), kobo),
  grandTotalKobo: kobo,
  rateTableName: z.string(),
});

export const fieldReport = z.object({
  kind: z.literal('FIELD'),
  summary: z.string().min(1),
  claimantFlags: z.array(z.object({ claimantToken: z.string(), flags: z.array(z.string()) })),
  recommendations: z.array(z.string()),
});

export const officeReport = z.object({
  kind: z.literal('OFFICE'),
  documentType: z.string().min(1),
  summary: z.string().min(1),
  clauses: z.array(
    z.object({
      title: z.string(),
      risk: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      issue: z.string(),
      suggestedRedline: z.string().optional(),
    }),
  ),
  missingClauses: z.array(z.string()),
});

export type Parsed<T> = { ok: true; value: T } | { ok: false; problem: string };

/** Problems list field paths only, never values. */
export function parseReply<T>(schema: z.ZodType<T>, text: string): Parsed<T> {
  let json: unknown;
  try {
    json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { ok: false, problem: 'The reply was not valid JSON.' };
  }
  const r = schema.safeParse(json);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, problem: r.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.code}`).join('; ') };
}
