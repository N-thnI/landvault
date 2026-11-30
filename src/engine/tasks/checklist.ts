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
  facts: { token: string; gps: boolean; phone: boolean }[],
  sharedNames: boolean,
  unnamed: number,
): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const add = (id: string, label: string, severity: Severity) => items.push({ id, label, severity });
  for (const c of inventory.claimants) {
    const fact = facts.find((f) => f.token === c.token);
    if (c.beaconTokens.length === 0) add(`beacon-${c.token}`, `${c.token}: no beacon recorded`, 'missing');
    if (c.plotSizeHa === undefined) add(`plot-${c.token}`, `${c.token}: plot size not recorded`, 'missing');
    if (!fact?.gps) add(`gps-${c.token}`, `${c.token}: GPS not recorded`, 'warning');
    if (!fact?.phone) add(`phone-${c.token}`, `${c.token}: no phone recorded`, 'info');
    if (!inventory.items.some((i) => i.claimantToken === c.token)) add(`items-${c.token}`, `${c.token}: no crops or structures recorded`, 'missing');
  }
  inventory.items.forEach((i, n) => {
    const plant = i.kind === 'TREE' || i.kind === 'CROP';
    if (plant && !i.maturity) add(`maturity-${n}`, `${i.claimantToken}: ${i.name} maturity not recorded, so it is valued at zero`, 'missing');
    if (i.count === undefined && i.areaSqm === undefined) add(`quantity-${n}`, `${i.claimantToken}: ${i.name} quantity not recorded`, 'missing');
  });
  if (unnamed > 0) add('unnamed', `${unnamed} form row(s) with no claimant name were left out`, 'missing');
  if (sharedNames) add('shared-names', 'Two claimants share a name. Use full names or C1, C2 in the notes, and check who owns each item.', 'warning');
  if (inventory.unparsedLines.length) add('unparsed', `${inventory.unparsedLines.length} note line(s) need manual entry`, 'warning');
  return items;
}
