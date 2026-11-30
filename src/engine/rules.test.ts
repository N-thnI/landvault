import { describe, expect, it } from 'vitest';
import type { EntityType } from './contract';
import { detect } from './rules';

const cases: [EntityType, string, string][] = [
  ['PHONE', 'call 08031234567 now', '08031234567'],
  ['PHONE', 'call 0803 123 4567 now', '0803 123 4567'],
  ['PHONE', 'call +2348031234567 now', '+2348031234567'],
  ['PHONE', 'call +234 803 123 4567 now', '+234 803 123 4567'],
  ['PHONE', 'call 234-703-123-4567 now', '234-703-123-4567'],
  ['EMAIL', 'mail a.b+c@mail.example.ng today', 'a.b+c@mail.example.ng'],
  ['ACCOUNT', 'pay into 0123456789 please', '0123456789'],
  ['ACCOUNT', 'Account No: 012 345 6789', '012 345 6789'],
  ['BVN_NIN', 'bvn 22212345678 ok', '22212345678'],
  ['BVN_NIN', 'nin 1234 5678 901 ok', '1234 5678 901'],
  ['GPS', 'at 6.45123, 3.39456 there', '6.45123, 3.39456'],
  ['GPS', 'at 6.45123°N, 3.39456°E there', '6.45123°N, 3.39456°E'],
  ['GPS', `at 6°27'04"N 3°23'40"E there`, `6°27'04"N 3°23'40"E`],
  ['GPS', 'Lat: 6.4512', '6.4512'],
  ['GPS', 'at 543210.12mE 712345.67mN there', '543210.12mE 712345.67mN'],
  ['BEACON', 'pillar SC/1234 found', 'SC/1234'],
  ['BEACON', 'pillar PB 45 found', 'PB 45'],
  ['BEACON', 'pillar SC/AN 4521 found', 'SC/AN 4521'],
  ['TITLE_REF', 'C of O No. 45/45/2019A issued', '45/45/2019A'],
  ['TITLE_REF', 'C of O ref 12/34/567, dated', '12/34/567'],
  ['TITLE_REF', 'C of O no. 12/34/567', '12/34/567'],
  ['TITLE_REF', 'see LS/D/4471/2016 there', 'LS/D/4471/2016'],
  ['TITLE_REF', 'Survey Plan No: OG/1123/88', 'OG/1123/88'],
  ['TITLE_REF', 'registered as No. 12 at page 34 in Volume 567 of', 'No. 12 at page 34 in Volume 567'],
  ['PLOT_REF', 'on Plot 45, Block 7 here', 'Plot 45, Block 7'],
  ['PLOT_REF', 'on plot 12A here', 'plot 12A'],
  ['ADDRESS', 'lives at 14 Adeola Bright Street, Surulere today', '14 Adeola Bright Street, Surulere'],
  ['ADDRESS', 'off Unity Close today', 'Unity Close'],
  ['ADDRESS', 'in Ikeja today', 'Ikeja'],
  ['ADDRESS', 'in Umuoji Village today', 'Umuoji'],
  ['PERSON', 'with Chief Zubelum Arodiogbu today', 'Zubelum Arodiogbu'],
  ['PERSON', 'with Mr. Arodiogbu today', 'Arodiogbu'],
  ['PERSON', 'Witness: Zubelum Arodiogbu', 'Zubelum Arodiogbu'],
  ['PERSON', 'Zubelum Arodiogbu (hereinafter called', 'Zubelum Arodiogbu'],
  ['PERSON', 'seen by Ngozi yesterday', 'Ngozi'],
  ['PERSON', 'presence of: Miss Ngozi Eze today', 'Ngozi Eze'],
  ['PERSON', 'presence of: Mr. Zubelum Eze today', 'Zubelum Eze'],
  ['PERSON', 'Witness: Zubelum Prince', 'Zubelum Prince'],
  ['PERSON', 'met Prince Zubelum today', 'Prince Zubelum'],
  ['PERSON', 'met Igwe Arodiogbu today', 'Igwe Arodiogbu'],
  ['COMPANY', 'by Harbour Crest Properties Nig Ltd today', 'Harbour Crest Properties Nig Ltd'],
  ['COMPANY', 'by Sunrise Farms Limited today', 'Sunrise Farms Limited'],
];

describe('detect', () => {
  it.each(cases)('%s in "%s"', (type, text, value) => {
    const hit = detect(text).find((m) => m.value === value);
    expect(hit?.type).toBe(type);
    expect(text.slice(hit!.start, hit!.end)).toBe(value);
  });

  it.each([
    'Cocoa: 40 mature, oil palm 12 immature',
    'Rent is N2,400,000.00 per annum',
    'Rent is ₦2400000000 in total',
    'Plot size 0.5 ha',
    'plot 0.5 ha of cassava',
    'Bungalow 120sqm and borehole x1',
    'The Landlord may terminate this agreement on three months notice.',
    'The Tenant shall keep the Premises in good repair.',
    'an Adequate supply',
    'the Tenant Improvements shall remain',
    'dated 3rd day of March 2026',
    'SAMPLE RATES — not an official schedule',
    '[PERSON_01] met [PLOT_REF_01] and [CLAIMANT_12]',
  ])('finds nothing in "%s"', (text) => {
    expect(detect(text)).toEqual([]);
  });

  it('marks labelled claimants', () => {
    expect(detect('Claimant 2: Zubelum Arodiogbu')[0]).toMatchObject({ value: 'Zubelum Arodiogbu', claimant: true });
  });
});

describe('name boundaries', () => {
  const of = (text: string) => detect(text).map((m) => [m.type, m.value]);

  it('does not run a name into a heading', () => {
    expect(of('in the name of Babatunde Olorunfemi\nTERMS AND CONDITIONS\n1. RENT: subject to the terms')).toEqual([['PERSON', 'Babatunde Olorunfemi']]);
  });

  it('still masks a capitalised surname on the next line', () => {
    expect(of('Chief Babatunde\nOLORUNFEMI\nsigned')[0][1]).toContain('OLORUNFEMI');
    expect(of('Chief Babatunde Ade\nGRANT\nsigned')[0][1]).toContain('GRANT');
  });

  it.each([' ', '\n'])('separates a person from a company joined by "and"', (gap) => {
    expect(of('Deed between Babatunde Olorunfemi and' + gap + 'Palmview Estates Nig Ltd, affecting')).toEqual([
      ['PERSON', 'Babatunde Olorunfemi'],
      ['COMPANY', 'Palmview Estates Nig Ltd'],
    ]);
  });

  it('keeps a company whose own name has "and" in it', () => {
    expect(of('paid to Okafor and Sons Ltd today')).toEqual([['COMPANY', 'Okafor and Sons Ltd']]);
    expect(of('paid to Emeka Okafor and Sons Ltd today')).toEqual([['COMPANY', 'Emeka Okafor and Sons Ltd']]);
  });
});
