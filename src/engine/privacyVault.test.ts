import { describe, expect, it } from 'vitest';
import { nameParts, PrivacyVault, type NewEntity } from './privacyVault';
import { TENANCY, TENANCY_SECRETS } from './testFixtures';

const person = (value: string, claimant = true): NewEntity => ({ type: 'PERSON', value, source: 'RULES', claimant });

function vault(text: string, ...entities: NewEntity[]): PrivacyVault {
  const v = new PrivacyVault();
  v.setText(text);
  v.add(entities);
  return v;
}

describe('masking', () => {
  it('masks the longest match first', () => {
    const v = vault('Chief Emeka Okafor spoke.', person('Emeka'), person('Chief Emeka Okafor'));
    expect(v.maskedText).toBe('Chief [CLAIMANT_01] spoke.');
  });

  it('gives partial mentions the same token', () => {
    const v = vault('Emeka Okafor came. Mr. Okafor left. EMEKA returned. Okafor’s farm.', person('Emeka Okafor'));
    expect(v.maskedText).toBe('[CLAIMANT_01] came. Mr. [CLAIMANT_01] left. [CLAIMANT_01] returned. [CLAIMANT_01]’s farm.');
  });

  it('respects word boundaries', () => {
    const v = vault('Ade has Adequate shade in Adeola.', person('Ade Bright'));
    expect(v.maskedText).toBe('[CLAIMANT_01] has Adequate shade in Adeola.');
  });

  it('ignores titles and suffixes as name parts', () => {
    expect(nameParts('Chief Dr Emeka Okafor')).toEqual(['emeka', 'okafor']);
    expect(nameParts('Harbour Crest Properties Nig Ltd')).toEqual(['harbour', 'crest']);
  });

  it('handles a name wrapped over two lines', () => {
    const v = vault('Emeka\n  Okafor', person('Emeka Okafor'));
    expect(v.maskedText).toBe('[CLAIMANT_01]');
  });

  it('uses one token for one phone number in any format', () => {
    const phone = (value: string): NewEntity => ({ type: 'PHONE', value, source: 'RULES' });
    const v = vault('08031234567 or +234 803 123 4567', phone('08031234567'), phone('+234 803 123 4567'));
    expect(v.maskedText).toBe('[PHONE_01] or [PHONE_01]');
  });

  it('turns adjacent parts of one name into one token', () => {
    const text = 'Harbour Crest Properties Ltd. Harbour Crest may enter.';
    const v = vault(text, { type: 'COMPANY', value: 'Harbour Crest Properties Ltd', source: 'RULES' });
    expect(v.maskedText).toBe('[COMPANY_01]. [COMPANY_01] may enter.');
    expect(v.rehydrate(v.maskedText)).toBe(text);
  });

  it('masks what is left of a partly overlapping match', () => {
    const v = vault('12 Okafor Street', { type: 'ADDRESS', value: '12 Okafor', source: 'RULES' }, { type: 'OTHER', value: 'Okafor Street', source: 'RULES' });
    expect(v.maskedText).not.toMatch(/12|Okafor|Street/);
  });

  it('never reuses a token already written in the document', () => {
    const v = vault('[CLAIMANT_01] is literal. Emeka Okafor.', person('Emeka Okafor'));
    expect(v.maskedText).toBe('[CLAIMANT_01] is literal. [CLAIMANT_02].');
  });

  it('keeps tokens stable across documents and never reuses them', () => {
    const v = vault('Emeka Okafor', person('Emeka Okafor'));
    v.setText('Zubelum Arodiogbu met Emeka Okafor');
    v.add([person('Zubelum Arodiogbu')]);
    expect(v.maskedText).toBe('[CLAIMANT_02] met [CLAIMANT_01]');
    v.setText('nobody');
    expect(v.state().entities).toEqual([]);
    expect(v.rehydrate('[CLAIMANT_01]')).toBe('Emeka Okafor');
  });

  it('masks the whole tenancy by rules alone', () => {
    const v = vault(TENANCY);
    v.addRuleMatches();
    const left = TENANCY_SECRETS.filter((s) => v.maskedText.toLowerCase().includes(s.toLowerCase()));
    expect(left, v.maskedText).toEqual([]);
    expect(v.leakScan(JSON.stringify({ document: v.maskedText }))).toEqual({ ok: true, leaks: [], allowedUnmasked: [] });
    expect(v.rehydrate(v.maskedText)).toBe(TENANCY);
    // Facts the cloud needs stay readable.
    for (const kept of ['N2,400,000.00', 'Two years', 'bungalow', 'seven days notice', 'TERMINATION']) expect(v.maskedText).toContain(kept);
  });
});

describe('names that are also titles', () => {
  it.each(['Ngozi Eze', 'Adaobi Igwe', 'Musa Baba', 'Prince Okafor'])('%s is masked in full, and its parts are scanned', (name) => {
    const v = vault(`Signed: ${name}. Later, ${name.split(' ')[1]} left.`);
    v.claimant(name, new Set());
    v.addRuleMatches();
    for (const part of name.split(' ')) {
      expect(v.maskedText).not.toContain(part);
      expect(v.leakScan(JSON.stringify({ t: `met ${part} there` })).ok).toBe(false);
    }
  });
});

describe('a second document', () => {
  it('does not give one person another person’s token', () => {
    const v = vault('Ngozi Balogun', person('Ngozi Balogun'));
    v.setText('Miss Ngozi Eze signed. Ngozi left.');
    v.addRuleMatches();
    expect(v.maskedText).toBe('Miss [PERSON_01] signed. [PERSON_01] left.');
    expect(v.rehydrate('[PERSON_01]')).toBe('Ngozi Eze');
    expect(v.rehydrate('[CLAIMANT_01]')).toBe('Ngozi Balogun');
  });

  it('still masks a lone name it knows, without guessing whose it is', () => {
    const v = vault('Zubelum Arodiogbu', person('Zubelum Arodiogbu'));
    v.setText('the keys are with zubelum next door');
    v.addRuleMatches();
    expect(v.maskedText).toBe('the keys are with [PERSON_01] next door');
    expect(v.rehydrate('[PERSON_01]')).toBe('zubelum');
  });

  it('keeps the token of the same full name or number', () => {
    const v = vault('Zubelum Arodiogbu SC/1234', person('Zubelum Arodiogbu'), { type: 'BEACON', value: 'SC/1234', source: 'RULES' });
    v.setText('seen by Zubelum Arodiogbu at SC/1234');
    v.addRuleMatches();
    expect(v.maskedText).toBe('seen by [CLAIMANT_01] at [BEACON_01]');
  });
});

describe('rehydrate', () => {
  const v = vault('Emeka Okafor and Mr. Okafor', person('Emeka Okafor'));
  it('restores the document exactly, partial mentions included', () => {
    expect(v.rehydrate(v.maskedText)).toBe('Emeka Okafor and Mr. Okafor');
  });
  it.each([
    ['[CLAIMANT_01] owns', 'Emeka Okafor owns'],
    ['CLAIMANT_01 owns', 'Emeka Okafor owns'],
    ["[CLAIMANT_01]'s land", "Emeka Okafor's land"],
    ['[claimant_1]', 'Emeka Okafor'],
    ['[CLAIMANT 01]', 'Emeka Okafor'],
    ['**CLAIMANT_01**', '**Emeka Okafor**'],
    ['CLAIMANT_011 and [CLAIMANT_99]', 'CLAIMANT_011 and [CLAIMANT_99]'],
  ])('%s', (from, to) => expect(v.rehydrate(from)).toBe(to));
});

describe('leakScan', () => {
  const v = vault('Emeka Okafor 08031234567', person('Emeka Okafor'), { type: 'PHONE', value: '08031234567', source: 'RULES' });
  it.each([
    ['full name', 'met Emeka Okafor'],
    ['surname alone', 'met OKAFOR there'],
    ['name split by a newline', 'met Emeka\nOkafor'],
    ['phone in another format', 'ring +234-803-123-4567'],
    ['phone with odd spacing', 'ring 0 803 123 45 67'],
    ['unknown email', 'mail x@y.example'],
  ])('catches %s', (_n, text) => expect(v.leakScan(JSON.stringify({ a: [text] })).ok).toBe(false));

  it('catches values used as object keys', () => {
    expect(v.leakScan(JSON.stringify({ Okafor: 1 })).ok).toBe(false);
  });
  it('catches a masked number sent as a JSON number', () => {
    const w = vault('1234567890', { type: 'ACCOUNT', value: '1234567890', source: 'RULES' });
    expect(w.leakScan('{"n":1234567890}').ok).toBe(false);
  });
  it('passes clean text and large amounts', () => {
    expect(v.leakScan(JSON.stringify({ a: '[CLAIMANT_01] has Adequate land', amountKobo: 1250000000 })).ok).toBe(true);
  });
});

describe('unmask everywhere', () => {
  const text = 'Emeka Okafor came. Mr. Okafor left. Ngozi Bello stayed.';
  const make = () => vault(text, person('Emeka Okafor'), person('Ngozi Bello'));

  it('unmasks every occurrence, lists it, and re-masks', () => {
    const v = make();
    const id = v.state().entities.find((e) => e.value === 'Emeka Okafor')!.id;
    const s = v.setAllowed(id, true);
    expect(s.maskedText).toBe('Emeka Okafor came. Mr. Okafor left. [CLAIMANT_02] stayed.');
    expect(s.entities.find((e) => e.id === id)?.allowed).toBe(true);
    expect(v.leakScan(JSON.stringify({ t: s.maskedText }))).toEqual({ ok: true, leaks: [], allowedUnmasked: ['Emeka Okafor'] });
    expect(v.leakScan(JSON.stringify({ t: 'Ngozi' })).ok).toBe(false);
    expect(v.leakScan(JSON.stringify({ t: s.maskedText }), { allow: [] }).ok).toBe(false);
    expect(v.rehydrate(s.maskedText)).toBe(text);
    expect(v.setAllowed(id, false).maskedText).toBe('[CLAIMANT_01] came. Mr. [CLAIMANT_01] left. [CLAIMANT_02] stayed.');
  });

  it('does not expose a relative who shares the surname', () => {
    const v = vault('Emeka Okafor. Ngozi Okafor. Mr. Okafor.', person('Emeka Okafor'), person('Ngozi Okafor'));
    const s = v.setAllowed(v.state().entities.find((e) => e.value === 'Emeka Okafor')!.id, true);
    expect(s.maskedText).toBe('Emeka Okafor. [CLAIMANT_02]. Mr. [CLAIMANT_02].');
    expect(v.leakScan(JSON.stringify({ t: s.maskedText })).ok).toBe(true);
  });

  it('does not carry over to the next document', () => {
    const v = make();
    v.setAllowed(v.state().entities[0].id, true);
    v.setText(text);
    expect(v.state().entities.some((e) => e.allowed)).toBe(false);
  });
});

describe('maskSelection', () => {
  it('masks highlighted text and later mentions', () => {
    const v = vault('The big iroko tree by the iroko stall.');
    expect(v.maskSelection('iroko', 'OTHER').maskedText).toBe('The big [OTHER_01] tree by the [OTHER_01] stall.');
  });
  it('masks part of a word when that is all the user picked', () => {
    expect(vault('ref XJ9981Z').maskSelection('9981', 'OTHER').maskedText).toBe('ref XJ[OTHER_01]Z');
  });
  it('copes with a selection that spans a token', () => {
    const v = vault('Emeka Okafor of Greenhill', person('Emeka Okafor'));
    expect(v.maskSelection('[CLAIMANT_01] of Greenhill', 'ADDRESS').maskedText).not.toContain('Greenhill');
  });
});

it('survives a save and restore', () => {
  const v = vault('Emeka Okafor', person('Emeka Okafor'));
  const w = new PrivacyVault();
  w.restore(structuredClone(v.snapshot()));
  expect(w.rehydrate('[CLAIMANT_01]')).toBe('Emeka Okafor');
  expect(JSON.stringify(v.snapshot())).not.toContain('text');
});

// Written to look like real files, not to suit the rules.
describe('unfamiliar documents, rules alone', () => {
  it.each([
    [
      `DEED OF ASSIGNMENT BETWEEN
MR. TERKUMA IORLIAM of House 9, Gboko Road, Makurdi, Benue State (hereinafter called "THE ASSIGNOR")
AND
DR. (MRS.) EBELECHUKWU ANYAOGU-WILLIAMS of 22B Sir Kashim Ibrahim Way, Maiduguri ("THE ASSIGNEE")
shown on Plan No. BN/1290/A of 12/06/2014 and registered as 34/34/112 at the Lands Registry.
The consideration is ₦18,500,000.00 paid to Zenith Bank account 2087654321.
Contact: t.iorliam@mail.example, 0705-555-0199.
IN WITNESS WHEREOF: Barr. Okezie Nwachukwu-Eke, NBA seal 44512.`,
      ['terkuma', 'iorliam', 'gboko', 'makurdi', 'benue', 'ebelechukwu', 'anyaogu', 'williams', 'kashim', 'maiduguri', 'bn/1290', '34/34/112', 'zenith', '2087654321', '0705', 'okezie', 'nwachukwu', '44512'],
      ['₦18,500,000.00', '12/06/2014'],
    ],
    [
      `Field notes. Mama Iyabo plot behind St. Peter's Church, Umuoma village. cocoa 45 mature, kola 6.
Beacon SC/CB 7712 missing. GPS N06 27.123 E003 23.456. Owner Pa Ekundayo Fasoranti (son: Kayode) tel 0802 555 0142.
Coordinates: 6.5244N 3.3792E. Plots 4, 5 and 6, Block XII, Alaba layout. Amount agreed N1250000000.
Caretaker is Hadiza Yakubu. Next of kin Blessing Etuk. 2 bedroom bungalow 10m x 12m. Chief Osborne's borehole.`,
      ['iyabo', 'peter', 'umuoma', '7712', '27.123', '23.456', 'ekundayo', 'fasoranti', 'kayode', '0142', '6.5244', '3.3792', 'plots 4', '5 and 6', 'xii', 'alaba', 'hadiza', 'yakubu', 'blessing', 'etuk', 'osborne'],
      ['cocoa 45 mature, kola 6', 'N1250000000', '2 bedroom bungalow 10m x 12m'],
    ],
  ])('document %#', (text, secrets, kept) => {
    const v = vault(text);
    v.addRuleMatches();
    expect(secrets.filter((x) => v.maskedText.toLowerCase().includes(x)), v.maskedText).toEqual([]);
    expect(kept.filter((x) => !v.maskedText.includes(x)), v.maskedText).toEqual([]);
    expect(v.leakScan(JSON.stringify({ d: v.maskedText })).leaks).toEqual([]);
    expect(v.rehydrate(v.maskedText)).toBe(text);
  });

  it('masks a reference that touches other characters', () => {
    const v = vault('ref27.123 E003', { type: 'GPS', value: '27.123 E', source: 'RULES' });
    expect(v.maskedText).toBe('ref[GPS_01]003');
  });

  it('does not stretch a place name into another word', () => {
    const v = vault('Abandoned land', { type: 'ADDRESS', value: 'Aba', source: 'RULES' });
    expect(v.maskedText).toBe('Abandoned land');
  });
});
