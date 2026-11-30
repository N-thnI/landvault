import { SAMPLE_RATES } from '../../data/sampleRates';
import type { ChecklistItem, FieldInventory, MaskedText } from '../contract';
import type { ClaimantResult } from '../fieldForm';
import { LABELS } from '../labels';
import { mentionsBuilding } from '../shorthand';

type Severity = ChecklistItem['severity'];

const OFFICE: { id: string; label: string; severity: Severity; re: RegExp }[] = [
  { id: 'rent-review', label: 'No rent review clause found', severity: 'missing', re: /rent\s+review|review\s+of\s+(?:the\s+)?rent/i },
  { id: 'break', label: 'No break clause found', severity: 'missing', re: /break\s+clause|early\s+termination|option\s+to\s+(?:break|determine)/i },
  {
    id: 'notice',
    label: 'No notice period found',
    severity: 'missing',
    re: /(?:months?|weeks?|days?)['’]?\s+(?:prior\s+)?(?:written\s+)?notice|notice\s+(?:period|of\s+(?:at\s+least\s+)?\w+)/i,
  },
  { id: 'deposit', label: 'No deposit terms found', severity: 'warning', re: /deposit/i },
  { id: 'repairs', label: 'No repair obligations found', severity: 'missing', re: /repair|maintenance/i },
  { id: 'subletting', label: 'No subletting or assignment terms found', severity: 'warning', re: /sub-?let|assign/i },
  { id: 'disputes', label: 'No dispute resolution clause found', severity: 'missing', re: /dispute|arbitrat|mediat/i },
  { id: 'law', label: 'No governing law clause found', severity: 'warning', re: /governing\s+law|governed\s+by/i },
];

export function rulesOnlyWarning(): ChecklistItem {
  return {
    id: 'rules-only',
    label: 'On-device AI did not check this text. Read it through and highlight any name or place still showing.',
    severity: 'warning',
  };
}

function canTerminate(masked: string, who: string): boolean {
  return new RegExp(
    `\\b${who}\\b[^.]{0,60}\\b(?:may|can|shall be entitled to|reserves the right to)\\b[^.]{0,60}\\b(?:terminate|determine|end)`,
    'i',
  ).test(masked);
}

export function officeChecklist(masked: MaskedText): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  if (/tenan(?:t|cy)|lease|lessee/i.test(masked)) {
    items.push(...OFFICE.filter((c) => !c.re.test(masked)).map(({ id, label, severity }) => ({ id, label, severity })));
    const landlord = canTerminate(masked, '(?:landlord|lessor)');
    if (landlord !== canTerminate(masked, '(?:tenant|lessee)')) {
      items.push({ id: 'one-sided', label: `Only the ${landlord ? 'landlord' : 'tenant'} appears able to terminate`, severity: 'warning' });
    }
  }
  if (!/sign(?:ed|ature)|in witness whereof/i.test(masked)) items.push({ id: 'signature', label: 'No signature block found', severity: 'missing' });
  return items;
}

export interface ClaimantFacts extends Pick<ClaimantResult, 'rejected' | 'conflictingArea' | 'repeated'> {
  phone: boolean;
}

const perHa = (n: number) => Math.round(n).toLocaleString('en-NG');

/** Stands per hectare above the sample maximum, per species. */
function densityWarnings(c: FieldInventory['claimants'][number]): { key: string; label: string }[] {
  if (!c.landAreaSqm) return [];
  const ha = c.landAreaSqm / 10_000;
  const max = SAMPLE_RATES.maxStandsPerHectare;
  const stands = new Map<string, { name: string; count: number; limit: number }>();
  const add = (key: string, name: string, count: number, limit: number) => {
    const row = stands.get(key) ?? { name, count: 0, limit };
    row.count += count;
    stands.set(key, row);
  };
  for (const t of c.trees) add(t.species, LABELS.tree[t.species], t.count, max.trees[t.species]);
  for (const k of c.crops) if (k.unit === 'STANDS') add(k.crop, LABELS.crop[k.crop], k.quantity, max.crops[k.crop]);
  return [...stands]
    .filter(([, r]) => r.count / ha > r.limit)
    .map(([key, r]) => ({
      key,
      label: `${r.count.toLocaleString('en-NG')} ${r.name.toLowerCase()} stands on ${Number(ha.toFixed(4))} ha is ${perHa(r.count / ha)} per ha, above the sample maximum of ${perHa(r.limit)}. Recount or check the area.`,
    }));
}

export function fieldChecklist(
  inventory: FieldInventory,
  facts: ReadonlyMap<string, ClaimantFacts>,
  sharedNames: boolean,
  unnamed: number,
): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  for (const c of inventory.claimants) {
    const t = c.token;
    const fact = facts.get(t);
    const add = (id: string, label: string, severity: Severity) => items.push({ id: `${id}-${t}`, label: `${t}: ${label}`, severity, claimantToken: t });
    const unread = inventory.unparsedLines.filter((l) => l.claimantToken === t);
    if (c.beaconTokens.length === 0) add('beacon', 'no beacon recorded', 'missing');
    if (c.landAreaSqm === undefined) add('area', 'land area not recorded, so density was not checked', 'missing');
    if (fact?.conflictingArea) add('area-conflict', 'the form and the notes give different land areas. The form was used.', 'warning');
    if (!c.gpsToken) add('gps', 'GPS not recorded', 'warning');
    if (!fact?.phone) add('phone', 'no phone recorded', 'info');
    if (c.buildings.length + c.trees.length + c.crops.length === 0) add('items', 'no buildings, trees or crops recorded', 'missing');
    const halfBuildings = (fact?.rejected.buildings ?? 0) + unread.filter((l) => mentionsBuilding(l.line)).length;
    if (halfBuildings > 0) add('specs', `${halfBuildings} building(s) left out of the valuation because specs are missing or unclear`, 'missing');
    const halfPlants = (fact?.rejected.trees ?? 0) + (fact?.rejected.crops ?? 0);
    if (halfPlants > 0) add('rows', `${halfPlants} tree or crop row(s) left out of the valuation because a value is missing or invalid`, 'missing');
    if (fact?.repeated) add('repeated', `${fact.repeated} item(s) appear in both the form and the notes and are counted twice. Remove one if they are the same.`, 'warning');
    if (unread.length > 0) add('unparsed', `${unread.length} note line(s) need manual entry`, 'warning');
    for (const d of densityWarnings(c)) add(`density-${d.key}`, d.label, 'warning');
  }
  if (unnamed > 0) items.push({ id: 'unnamed', label: `${unnamed} form row(s) with no claimant name were left out`, severity: 'missing' });
  if (sharedNames) items.push({ id: 'shared-names', label: 'Two claimants share a name. Check who owns each item.', severity: 'warning' });
  return items;
}
