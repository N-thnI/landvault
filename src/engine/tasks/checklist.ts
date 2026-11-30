import type { ChecklistItem, FieldInventory, MaskedText } from '../contract';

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

export function fieldChecklist(
  inventory: FieldInventory,
  missingPhone: ReadonlySet<string>,
  sharedNames: boolean,
  unnamed: number,
): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const add = (id: string, label: string, severity: Severity, claimantToken?: string) =>
    items.push({ id, label, severity, ...(claimantToken ? { claimantToken } : {}) });
  for (const c of inventory.claimants) {
    const t = c.token;
    if (c.beaconTokens.length === 0) add(`beacon-${t}`, `${t}: no beacon recorded`, 'missing', t);
    if (c.landAreaSqm === undefined) add(`area-${t}`, `${t}: land area not recorded`, 'missing', t);
    if (!c.gpsToken) add(`gps-${t}`, `${t}: GPS not recorded`, 'warning', t);
    if (missingPhone.has(t)) add(`phone-${t}`, `${t}: no phone recorded`, 'info', t);
    if (c.buildings.length + c.trees.length + c.crops.length === 0) add(`items-${t}`, `${t}: no buildings, trees or crops recorded`, 'missing', t);
  }
  if (unnamed > 0) add('unnamed', `${unnamed} form row(s) with no claimant name were left out`, 'missing');
  if (sharedNames) add('shared-names', 'Two claimants share a name. Check who owns each item.', 'warning');
  if (inventory.unparsedLines.length) add('unparsed', `${inventory.unparsedLines.length} note line(s) need manual entry`, 'warning');
  return items;
}
