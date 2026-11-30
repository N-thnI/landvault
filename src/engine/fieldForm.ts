import type { ClaimantInput, FieldInventory, MaskedText } from './contract';
import type { NewEntity } from './privacyVault';
import { building, crop, landArea, landUse, tree } from './schemas';
import { parseNotes } from './shorthand';

const filled = (s: string | undefined): s is string => Boolean(s?.trim());

/** A bare "45" is written as "Plot 45", so masking it can't touch "45 mature cocoa". */
function labelled(label: string, value: string): string {
  const v = value.trim();
  return /^[a-z]{2,}/i.test(v) || v.includes('/') ? v : `${label} ${v}`;
}

const plotRef = (c: ClaimantInput) => (filled(c.plotNumber) ? labelled('Plot', c.plotNumber) : undefined);
const beaconRefs = (c: ClaimantInput) => c.beaconIds.filter(filled).map((b) => labelled('Beacon', b));

/** Everything the form tells us is identifying, apart from the claimant's name. */
export function knownEntities(c: ClaimantInput): NewEntity[] {
  const of = (type: NewEntity['type'], value: string): NewEntity => ({ type, value, source: 'RULES' });
  const plot = plotRef(c);
  return [
    ...(filled(c.phone) ? [of('PHONE', c.phone)] : []),
    ...(filled(c.gps) ? [of('GPS', c.gps)] : []),
    ...(plot ? [of('PLOT_REF', plot)] : []),
    ...beaconRefs(c).map((b) => of('BEACON', b)),
    ...(filled(c.familyOrCommunity) ? [{ ...of('ADDRESS', c.familyOrCommunity), prefix: 'COMMUNITY' as const }] : []),
  ];
}

/** The text that is masked and shown in the privacy pane. */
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

type Structured = FieldInventory['claimants'][number];

export interface ClaimantResult {
  claimant: Structured;
  unparsed: string[];
  /** Form rows left out of the valuation because something is missing or invalid. */
  rejected: { buildings: number; trees: number; crops: number };
  conflictingArea: boolean;
  /** Items that look the same in the form and in the notes. Both are counted. */
  repeated: number;
}

/** Validated form rows first, then the shorthand parser on the masked notes. */
export function structureClaimant(
  c: ClaimantInput,
  token: string,
  tokenFor: (value: string) => string | undefined,
  maskedNotes: MaskedText,
): ClaimantResult {
  const rejected = { buildings: 0, trees: 0, crops: 0 };
  const valid = <T>(rows: unknown[], check: (row: unknown) => T | undefined, kind: keyof typeof rejected): T[] =>
    rows.flatMap((row) => {
      const ok = check(row);
      if (ok === undefined) rejected[kind]++;
      return ok === undefined ? [] : [ok];
    });
  const notes = parseNotes(maskedNotes);
  const formArea = landArea.safeParse(c.landAreaSqm).data;
  const use = landUse.safeParse(c.landUse).data;
  const area = formArea ?? notes.landAreaSqm;
  const plotToken = tokenFor(plotRef(c) ?? '');
  const gpsToken = tokenFor(c.gps ?? '');
  const buildings = valid(c.buildings, (r) => building.safeParse(r).data, 'buildings');
  const trees = valid(c.trees, (r) => tree.safeParse(r).data, 'trees');
  const crops = valid(c.crops, (r) => crop.safeParse(r).data, 'crops');
  const key = (row: object) => JSON.stringify(Object.entries(row).filter(([k]) => k !== 'id').sort());
  const inForm = new Set([...buildings, ...trees, ...crops].map(key));
  const repeated = [...notes.buildings, ...notes.trees, ...notes.crops].filter((row) => inForm.has(key(row))).length;
  return {
    claimant: {
      token,
      ...(area !== undefined ? { landAreaSqm: area } : {}),
      ...(use ? { landUse: use } : {}),
      ...(plotToken ? { plotToken } : {}),
      ...(gpsToken ? { gpsToken } : {}),
      beaconTokens: [...new Set([...beaconRefs(c).flatMap((b) => tokenFor(b) ?? []), ...notes.beaconTokens])],
      buildings: [...buildings, ...notes.buildings],
      trees: [...trees, ...notes.trees],
      crops: [...crops, ...notes.crops],
    },
    unparsed: notes.unparsed,
    rejected,
    repeated,
    conflictingArea: formArea !== undefined && notes.landAreaSqm !== undefined && formArea !== notes.landAreaSqm,
  };
}
