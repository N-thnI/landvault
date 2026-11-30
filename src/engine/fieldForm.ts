import type { ClaimantInput, CompensationResult, CropType, FieldInventory, MaskedText, TreeSpecies } from './contract';
import type { NewEntity } from './privacyVault';
import { parseNotes } from './tasks/structureField';

const filled = (s: string | undefined): s is string => Boolean(s?.trim());

/** A bare "45" is written as "Plot 45", so masking it can't touch "45 mature cocoa". */
function labelled(label: string, value: string): string {
  const v = value.trim();
  return /^[a-z]{2,}/i.test(v) || v.includes('/') ? v : `${label} ${v}`;
}

const plotRef = (c: ClaimantInput) => (filled(c.plotNumber) ? labelled('Plot', c.plotNumber) : undefined);
const beaconRefs = (c: ClaimantInput) => c.beaconIds.filter(filled).map((b) => labelled('Beacon', b));

/** "Umuoma village" is also mentioned as just "Umuoma". */
function shortPlace(s: string): string {
  return s
    .replace(/(?:\s+(?:family|community|village|town|kingdom|clan|compound))+\s*$/i, '')
    .replace(/^the\s+/i, '')
    .trim();
}

export function knownEntities(c: ClaimantInput): NewEntity[] {
  const of = (type: NewEntity['type'], value: string): NewEntity => ({ type, value, source: 'RULES' });
  const place = filled(c.familyOrCommunity) ? c.familyOrCommunity : undefined;
  const plot = plotRef(c);
  return [
    { ...of('PERSON', c.name), claimant: true },
    ...(filled(c.phone) ? [of('PHONE', c.phone)] : []),
    ...(filled(c.gps) ? [of('GPS', c.gps)] : []),
    ...(plot ? [of('PLOT_REF', plot)] : []),
    ...beaconRefs(c).map((b) => of('BEACON', b)),
    ...(place ? [...new Set([place.trim(), shortPlace(place)])].filter(Boolean).map((p) => of('ADDRESS', p)) : []),
  ];
}

/** The text that is masked and shown in the privacy column. */
export function formText(claimants: ClaimantInput[]): string {
  return claimants
    .map((c, i) =>
      [
        `Claimant ${i + 1}: ${c.name}`,
        filled(c.phone) && `Phone: ${c.phone}`,
        filled(c.familyOrCommunity) && `Family or community: ${c.familyOrCommunity}`,
        plotRef(c) && `Plot: ${plotRef(c)}`,
        beaconRefs(c).length > 0 && `Beacons: ${beaconRefs(c).join(', ')}`,
        filled(c.gps) && `GPS: ${c.gps}`,
        c.landAreaSqm !== undefined && `Land area: ${c.landAreaSqm} sqm`,
        filled(c.titleOrTenureNote) && `Title or tenure: ${c.titleOrTenureNote}`,
        filled(c.notes) && `Notes:\n${c.notes}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}

const TREES: Record<string, TreeSpecies> = {
  Cocoa: 'COCOA',
  'Oil palm': 'OIL_PALM',
  'Kola nut': 'KOLANUT',
  Mango: 'MANGO',
  Orange: 'CITRUS',
  Plantain: 'PLANTAIN_BANANA',
  Banana: 'PLANTAIN_BANANA',
};
const CROPS: Record<string, CropType> = { Cassava: 'CASSAVA', Yam: 'YAM', Maize: 'MAIZE' };

type Structured = FieldInventory['claimants'][number];

/** Form data first, then shorthand lines the original parser reads in full. The rest is listed for a person. */
export function structureClaimant(
  c: ClaimantInput,
  token: string,
  tokenFor: (value: string) => string | undefined,
  maskedNotes: MaskedText,
): { claimant: Structured; unparsed: string[] } {
  const plotToken = tokenFor(plotRef(c) ?? '');
  const gpsToken = tokenFor(c.gps ?? '');
  const claimant: Structured = {
    token,
    ...(c.landAreaSqm !== undefined ? { landAreaSqm: c.landAreaSqm } : {}),
    ...(c.landUse ? { landUse: c.landUse } : {}),
    ...(plotToken ? { plotToken } : {}),
    ...(gpsToken ? { gpsToken } : {}),
    beaconTokens: beaconRefs(c).flatMap((b) => tokenFor(b) ?? []),
    buildings: structuredClone(c.buildings),
    trees: structuredClone(c.trees),
    crops: structuredClone(c.crops),
  };
  const unparsed: string[] = [];
  for (const line of maskedNotes.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const r = parseNotes(line as MaskedText, [{ token, beaconTokens: [] }]);
    const trees: Structured['trees'] = [];
    const crops: Structured['crops'] = [];
    for (const { name, claimantToken, count, areaSqm, maturity } of r.items) {
      const id = crypto.randomUUID();
      if (claimantToken !== token || !maturity) continue;
      const stands = count !== undefined && areaSqm === undefined ? count : undefined;
      if (TREES[name] && stands !== undefined) trees.push({ id, species: TREES[name], count: stands, maturity });
      else if (CROPS[name] && stands !== undefined) crops.push({ id, crop: CROPS[name], quantity: stands, unit: 'STANDS', maturity });
      else if (CROPS[name] && areaSqm !== undefined && count === undefined) {
        crops.push({ id, crop: CROPS[name], quantity: areaSqm / 10_000, unit: 'HECTARES', maturity });
      }
    }
    const beacons = r.claimants[0].beaconTokens;
    const read = trees.length + crops.length;
    if (r.unparsedLines.length > 0 || read !== r.items.length || (read === 0 && beacons.length === 0)) {
      unparsed.push(line);
      continue;
    }
    claimant.trees.push(...trees);
    claimant.crops.push(...crops);
    for (const b of beacons) if (!claimant.beaconTokens.includes(b)) claimant.beaconTokens.push(b);
  }
  return { claimant, unparsed };
}

/** STUB until the valuation upgrade: no lines, zero totals. */
export function emptyCompensation(inventory: FieldInventory): CompensationResult {
  const tokens = inventory.claimants.map((c) => c.token);
  return {
    lines: [],
    byClaimant: Object.fromEntries(tokens.map((t) => [t, { buildingsKobo: 0, treesKobo: 0, cropsKobo: 0, totalKobo: 0 }])),
    totalsByClaimant: Object.fromEntries(tokens.map((t) => [t, 0])),
    grandTotalKobo: 0,
    rateTableName: 'SAMPLE RATES — Not an official statutory schedule',
  };
}
