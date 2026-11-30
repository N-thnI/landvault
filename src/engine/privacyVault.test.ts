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
