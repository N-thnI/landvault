import type { EntityType } from './contract';

export interface RuleMatch {
  type: EntityType;
  value: string;
  start: number;
  end: number;
  confidence: number;
  claimant?: boolean;
}

/** Titles and company suffixes never identify anyone on their own. */
const TITLES =
  'mr mrs ms miss dr chief alhaji alhaja otunba engr barr barrister prof professor pastor rev reverend mallam malam sir lady hon honourable esv surv arc esq elder madam mama papa pa deacon deaconess hrh'.split(
    ' ',
  );
const SUFFIXES =
  'ltd limited plc nig nigeria nigerian enterprises enterprise llp co company inc sons brothers ventures chambers properties property estate estates associates partners bank homes global international services service investment investments resources holdings group trust realty construction farms farm family clan kingdom compound heirs and the of for'.split(
    ' ',
  );
/**
 * Titles that are also ordinary names, such as the surname Eze. They are always treated
 * as part of the name, because leaving one readable could leak a real surname.
 */
const TITLE_NAMES = '(?:Oba|OBA|Igwe|IGWE|Eze|EZE|Prince|PRINCE|Princess|PRINCESS|Baba|BABA|Iya|IYA|Nna|NNA|Nne|NNE)';
/** Document words that look like names when capitalised. */
const DOCUMENT_WORDS =
  'landlord tenant lessor lessee claimant claimants assignor assignee witness guarantor caretaker agent owner occupier party parties premises agreement tenancy lease deed assignment rent review term clause schedule whereas between now this that name address phone telephone tel email date signed signature sealed delivered presence occupation account number no plot block beacon beacons gps survey plan certificate occupancy title state local government area village community town street road notes site valuation report valuer surveyor lawyer solicitor missing unknown section article commencement payment termination notice covenants covenant repairs repair deposit use user subletting insurance dispute resolution governing law general provisions by in on at to from with is are shall may will must can agrees agreed covenants hereby further also not was her his their its he she they each any all if where when upon both said above named hereinafter hereby nin bvn mobile contact family community description property building bungalow borehole cocoa cassava plantain oil palm mature immature seedling trees crops next kin'.split(
    ' ',
  );
export const NAME_STOPWORDS: ReadonlySet<string> = new Set([...TITLES, ...SUFFIXES]);
const CUT_WORDS: ReadonlySet<string> = new Set(DOCUMENT_WORDS);

export const wordsOf = (s: string): string[] => s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];

/** True when a phrase holds no word that could identify someone. */
export function isGenericPhrase(value: string): boolean {
  return wordsOf(value).every((w) => {
    const l = w.toLowerCase();
    return NAME_STOPWORDS.has(l) || CUT_WORDS.has(l);
  });
}

export function stripTitles(value: string): string {
  let v = value.trim();
  const re = new RegExp(`^(?:${TITLES.join('|')})(?:\\.\\s*|\\s+)`, 'i');
  while (re.test(v)) v = v.replace(re, '');
  return v;
}

const GIVEN_NAMES = new Set(
  (
    'emeka ngozi chinedu chidi chioma nneka ifeoma obinna ikenna kelechi uchenna amaka adaeze nkechi chukwuma chukwudi uche obi ' +
    'ade adebayo adeola adewale ademola adeyemi folake funke bola bolanle babatunde tunde olumide olusegun segun oluwaseun seun kehinde iyabo kayode ekundayo taiwo yetunde ronke temitope tope wale kunle femi gbenga dapo sade shade bisi ayodele ayo tosin damilola ' +
    'musa ibrahim abubakar aminu bello sani usman yusuf fatima hadiza yakubu aisha hauwa zainab halima garba suleiman abdullahi mohammed muhammed ahmed umar ' +
    'efe ese oghenekaro osaze osagie ovie ekaette effiong okon udo bassey ime ' +
    'okafor okeke okonkwo okoro okoye nwosu nwankwo eze onyekachi ezeh obi ojo oni adeleke ogunleye ogunbanjo afolabi balogun bakare akande akinola oladipo olawale salami lawal danjuma ogundipe adekunle adesina adeniyi igwe nnamdi ekwueme'
  ).split(/\s+/),
);

const PLACES =
  'Lagos|Ikeja|Lekki|Surulere|Yaba|Ajah|Ikoyi|Epe|Ikorodu|Badagry|Abuja|Gwarinpa|Wuse|Garki|Maitama|Asokoro|Ibadan|Abeokuta|Ijebu[- ]Ode|Osogbo|Ilesa|Ile[- ]Ife|Akure|Ondo|Ado[- ]Ekiti|Benin City|Warri|Asaba|Onitsha|Awka|Nnewi|Enugu|Nsukka|Owerri|Umuahia|Aba|Abakaliki|Port Harcourt|Calabar|Uyo|Yenagoa|Ilorin|Lokoja|Makurdi|Jos|Kaduna|Zaria|Kano|Katsina|Sokoto|Maiduguri|Bauchi|Gombe|Yola|Jalingo|Minna';

const W = "[A-Z][\\p{L}'’-]+"; // capitalised word
const S = '(?:[ \\t]+|[ \\t]*\\r?\\n[ \\t]*)'; // space or one line break
const NAME = `${W}(?:${S}(?:[A-Z]\\.|${W})){0,3}`;
const FULL_NAME = `${W}(?:${S}(?:[A-Z]\\.|${W})){1,3}`;
const TITLE_RE = `(?:${[...new Set(TITLES.flatMap((t) => [t[0].toUpperCase() + t.slice(1), t.toUpperCase()]))].join('|')})`;
const TITLED = `(?:${TITLE_RE}(?:\\.[ \\t]*|${S})(?:\\([A-Za-z]+\\.?\\)[ \\t]*)?)`;
const STREET =
  '(?:Street|STREET|St\\.|Road|ROAD|Rd\\.?|Avenue|AVENUE|Ave\\.?|Close|CLOSE|Crescent|CRESCENT|Cres\\.?|Drive|DRIVE|Lane|LANE|Way|WAY|Boulevard|Expressway|Layout|Estate|Quarters|Terrace)(?![\\p{L}])';
const REF = '[A-Z0-9][A-Z0-9/.\\-]*\\d[A-Z0-9/.\\-]*';

interface Rule {
  type: EntityType;
  confidence: number;
  re: RegExp;
  name?: boolean; // apply name clean-up to group 1
  claimant?: boolean;
  accept?: (value: string, text: string, start: number) => boolean;
}

const digits = (s: string) => s.replace(/\D/g, '');
const notMoney = (_v: string, text: string, start: number) => !/(?:₦|NGN|\bN|#|\$)\s*$/.test(text.slice(Math.max(0, start - 5), start));
const rx = (src: string, flags = '') => new RegExp(src, 'gdu' + flags);

// Group 1, when present, is the value to mask. Order breaks ties.
const RULES: Rule[] = [
  { type: 'EMAIL', confidence: 0.99, re: rx('[\\w.+\\-]+@[\\w\\-]+(?:\\.[\\w\\-]+)+') },
  {
    type: 'PHONE',
    confidence: 0.98,
    re: rx('(?<![\\d/.])(?:\\+?234[\\s\\-]?(?:\\(0\\)|0)?|\\(?0)[\\s\\-]?[789][01]\\)?(?:[\\s\\-]?\\d){8}(?!\\d)'),
  },
  { type: 'PHONE', confidence: 0.85, re: rx('(?<![\\d/.])(?:\\+234[\\s\\-]?\\d{1,2}|0[1-9]\\d?)[\\s\\-]\\d{3}[\\s\\-]?\\d{4}(?!\\d)') },
  { type: 'BVN_NIN', confidence: 0.95, re: rx('(?<![\\d.,/])\\d{11}(?!\\d)'), accept: notMoney },
  {
    type: 'BVN_NIN',
    confidence: 0.9,
    re: rx('(?<![\\d.,/])\\d{3,4}[ \\-]\\d{3,4}[ \\-]\\d{3,4}(?!\\d)'),
    accept: (v) => digits(v).length === 11,
  },
  { type: 'ACCOUNT', confidence: 0.9, re: rx('(?<![\\d.,/])\\d{10}(?!\\d)'), accept: notMoney },
  {
    type: 'ACCOUNT',
    confidence: 0.9,
    re: rx('(?:account|acct|a/c)(?:\\s*(?:no|number|num))?\\.?\\s*[:#\\-]?\\s*(\\d(?:[ \\-]?\\d){9})(?!\\d)', 'i'),
  },
  {
    type: 'GPS',
    confidence: 0.97,
    re: rx(
      '(?<![\\d.])\\d{1,3}\\s*°\\s*\\d{1,2}(?:\\.\\d+)?\\s*[\'′’](?:\\s*\\d{1,2}(?:\\.\\d+)?\\s*(?:["″”]|\'\'))?\\s*[NSEW]?(?:\\s*[,;/]?\\s*\\d{1,3}\\s*°\\s*\\d{1,2}(?:\\.\\d+)?\\s*[\'′’](?:\\s*\\d{1,2}(?:\\.\\d+)?\\s*(?:["″”]|\'\'))?\\s*[NSEW]?)?',
    ),
  },
  {
    type: 'GPS',
    confidence: 0.95,
    re: rx('(?<![\\d.])[+\\-]?\\d{1,2}\\.\\d{3,}\\s*°?\\s*[NS]?\\s*[,;/ ]\\s*(?:[Ll]on(?:g|gitude)?[:\\s]*)?[+\\-]?\\d{1,3}\\.\\d{3,}(?:\\s*°?\\s*[EW](?!\\p{L}))?'),
  },
  { type: 'GPS', confidence: 0.9, re: rx('(?<![\\d.])[+\\-]?\\d{1,3}\\.\\d{3,}\\s*°?\\s*[NSEW](?![\\p{L}\\p{N}])') },
  { type: 'GPS', confidence: 0.9, re: rx('\\b(?:lat|latitude|lon|long|lng|longitude)\\b\\.?\\s*[:=]?\\s*([+\\-]?\\d{1,3}\\.\\d{2,})', 'i') },
  { type: 'GPS', confidence: 0.9, re: rx('(?<![\\d.])\\d{6,7}(?:\\.\\d+)?\\s*m?\\s*[EN](?![\\p{L}\\p{N}])(?:\\s*[,;]?\\s*\\d{6,7}(?:\\.\\d+)?\\s*m?\\s*[EN](?![\\p{L}\\p{N}]))?') },
  {
    type: 'GPS',
    confidence: 0.95,
    re: rx('\\b[NS]\\s*\\d{1,2}[°\\s]\\s*\\d{1,2}(?:\\.\\d+)?[\'′’]?(?:\\s*\\d{1,2}(?:\\.\\d+)?["″”])?\\s*[,;]?\\s*[EW]\\s*\\d{1,3}[°\\s]\\s*\\d{1,2}(?:\\.\\d+)?[\'′’]?(?:\\s*\\d{1,2}(?:\\.\\d+)?["″”])?'),
  },
  { type: 'GPS', confidence: 0.95, re: rx('\\b[NS]\\s*\\d{1,2}\\.\\d{3,}°?\\s*[,;]?\\s*[EW]\\s*\\d{1,3}\\.\\d{3,}') },
  { type: 'TITLE_REF', confidence: 0.9, re: rx('\\bregistered\\s+as\\s+(?:No\\.?\\s*)?(\\d{1,5}/\\d{1,5}/\\d{1,6}[A-Z]?)', 'i') },
  { type: 'OTHER', confidence: 0.85, re: rx('\\bseal\\s*(?:No\\.?)?\\s*[:#]?\\s*(\\d{3,8})', 'i') },
  {
    type: 'TITLE_REF',
    confidence: 0.95,
    re: rx(
      `(?:C\\s?of\\s?O|C/O|Certificate\\s+of\\s+Occupancy|R\\s?of\\s?O|Right\\s+of\\s+Occupancy|Survey\\s+Plan|Plan|File|Title|Deed)\\s*(?:(?:[Nn]o|NO|[Nn]umber|[Rr]ef|REF|[Rr]eference|[Nn]os)\\.?)?\\s*[:#]?\\s*(${REF})`,
    ),
    accept: (v) => /[/\-]/.test(v) || digits(v).length >= 3,
  },
  { type: 'TITLE_REF', confidence: 0.85, re: rx('\\b[A-Z]{2,6}(?:/[A-Z0-9\\-]{1,10}){2,}\\b'), accept: (v) => /\d/.test(v) },
  {
    type: 'TITLE_REF',
    confidence: 0.9,
    re: rx('(?:No\\.?\\s*)?\\d{1,5}\\s*,?\\s*(?:at|on)?\\s*pages?\\s*\\d{1,5}\\s*,?\\s*(?:in|of)?\\s*(?:the\\s*)?vol(?:ume|\\.)?\\s*\\d{1,6}', 'i'),
  },
  {
    type: 'BEACON',
    confidence: 0.95,
    re: rx('\\b(?:SC|PBS|PBC|PBD|PB|BCN|TBM)(?:[/ \\-]{0,2}[A-Z]{1,3})?[/ \\-]{0,2}\\d{1,6}[A-Z]{0,2}\\b'),
  },
  {
    type: 'BEACON',
    confidence: 0.85,
    re: rx('\\b[Bb]eacons?(?:\\s*(?:No|Nos|ID|IDs)\\.?)?\\s*[:#]?\\s*([A-Z]{1,3}[/ \\-]?[A-Z]{0,3}[/ \\-]?\\d{1,6}[A-Z]?)\\b'),
  },
  { type: 'OTHER', confidence: 0.9, re: rx('\\bRC[\\s:.\\-]*(?:No\\.?\\s*)?\\d{4,8}\\b') },
  {
    type: 'PLOT_REF',
    confidence: 0.92,
    re: rx(
      '\\b(?:Plot|PLOT|plot)s?\\s+(?:(?:No|Number)\\.?\\s*)?(?:\\d{1,5}[A-Z]?|[A-Z]{1,3}[\\-/]?\\d{1,5})(?:[/\\-]\\w{1,6})*(?![\\d.]|\\s*(?:ha|sqm|hectares?|m2|m²|acres?)\\b)(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*)\\d{1,5}[A-Z]?(?![\\d.]|\\s*(?:ha|sqm|hectares?|m2|m²|acres?)\\b))*(?:\\s*,?\\s*Block\\s+\\w{1,5}\\b)?',
    ),
  },
  { type: 'PLOT_REF', confidence: 0.85, re: rx('\\b(?:Block|BLOCK|Flat|FLAT|Suite)\\s+(?:No\\.?\\s*)?(?:\\d{1,4}[A-Z]?|[A-Z]\\d{0,4}|[IVX]{1,6})\\b') },
  {
    type: 'ADDRESS',
    confidence: 0.92,
    re: rx(`(?:(?:No|NO|Number)\\.?\\s*)?\\b\\d{1,4}[A-Z]?\\s*,?${S}(?:[A-Z][\\p{L}'’.\\-]*${S}){1,5}${STREET}(?:,\\s*${W}(?:[ \\t]+${W}){0,2}){0,4}`),
  },
  {
    type: 'ADDRESS',
    confidence: 0.85,
    re: rx(`\\b(?:[A-Z][\\p{L}'’\\-]+[ \\t]+){1,4}(?:Street|Road|Avenue|Close|Crescent|Drive|Lane|Way|Layout|Estate|Expressway)(?!\\p{L})`),
    accept: (v) => !isGenericPhrase(v.replace(/\S+$/, '')),
  },
  {
    type: 'ADDRESS',
    confidence: 0.85,
    re: rx(
      `\\b(${W}(?:[ \\-]${W}){0,2})[ \\t]+(?:State|STATE|[Vv]illage|[Cc]ommunity|[Tt]own|[Ll]ayout|LGA|L\\.G\\.A|Local\\s+Government|Village|Community|Town|Kingdom|Autonomous\\s+Community)(?!\\p{L})`,
    ),
    name: true,
  },
  { type: 'ADDRESS', confidence: 0.8, re: rx(`(?<!\\p{L})(?:${PLACES}|${PLACES.toUpperCase()})(?!\\p{L})`) },
  {
    type: 'COMPANY',
    confidence: 0.9,
    re: rx(
      `\\b((?:[A-Z][\\p{L}\\p{N}'’.\\-]*${S}(?:(?:&|and|of)${S})?){1,6}(?:\\(?(?:Nig|NIG|Nigeria|NIGERIA)\\.?\\)?${S})?(?:Ltd|LTD|Limited|LIMITED|Plc|PLC|LLP|Enterprises|ENTERPRISES|Ventures|VENTURES|Chambers|Associates|Properties|Bank))(?!\\p{L})`,
    ),
    name: true,
  },
  {
    type: 'ADDRESS',
    confidence: 0.85,
    re: rx(
      `(?<!\\p{L})((?:St\\.?[ \\t]+)?${W}(?:[ \\t]+${W}){0,3}[ \\t]+(?:Church|Cathedral|Mosque|Market|School|College|Hospital|Clinic|Palace|Hotel|Station|Barracks|River|Stream))(?!\\p{L})`,
    ),
    accept: (v) => !isGenericPhrase(v.replace(/\S+$/, '')) && !/^(?:The|A|An|No|Any|Open)\s+\S+$/.test(v),
  },
  {
    type: 'PERSON',
    confidence: 0.85,
    re: rx(
      `\\b(?:(?:[Cc]aretaker|[Oo]wner|[Ll]andlord|[Tt]enant|[Cc]laimant|[Ww]itness|[Aa]gent|[Ss]on|[Dd]aughter|[Ww]ife|[Hh]usband|[Bb]rother|[Ss]ister|[Ff]ather|[Mm]other|[Uu]ncle|[Aa]unt)(?:[ \\t]+(?:is|was|called|named)[ \\t]+|[ \\t]*[:\\-–][ \\t]*)|[Nn]ext of [Kk]in(?:[ \\t]+is)?[ \\t:\\-–]+)${TITLED}*(${NAME})`,
    ),
    name: true,
  },
  { type: 'PERSON', confidence: 0.9, re: rx(`(?<!\\p{L})(${TITLE_NAMES}${S}${NAME})`), name: true },
  { type: 'PERSON', confidence: 0.9, re: rx(`(?<!\\p{L})${TITLED}+(${NAME})`), name: true },
  { type: 'PERSON', confidence: 0.88, re: rx(`\\b(?:Claimant|CLAIMANT|Owner)\\s*(?:\\d+|[Nn]ame)?\\s*[:\\-–]\\s*${TITLED}*(${NAME})`), name: true, claimant: true },
  {
    type: 'PERSON',
    confidence: 0.85,
    re: rx(
      `\\b(?:[Nn]ame|NAME|Landlord|LANDLORD|Tenant|TENANT|Lessor|Lessee|Assignor|Assignee|Witness|Guarantor|Caretaker|[Nn]ext of [Kk]in|Agent|Solicitor|Signed by|SIGNED BY|Signed)\\s*[:\\-–]\\s*${TITLED}*(${NAME})`,
    ),
    name: true,
  },
  { type: 'PERSON', confidence: 0.85, re: rx(`\\b(?:BETWEEN|Between|between|AND|And)\\s*:?\\s+${TITLED}*(${FULL_NAME})(?=\\s*(?:,|\\(|of\\b))`), name: true },
  {
    type: 'PERSON',
    confidence: 0.85,
    re: rx(`(?<!\\p{L})(${FULL_NAME})(?=\\s*,?\\s*\\((?:[Hh]ereinafter|[Hh]ereafter|[Tt]he\\s+["“']))`),
    name: true,
  },
  {
    type: 'PERSON',
    confidence: 0.75,
    re: rx(`(?<!\\p{L})(${NAME})`),
    name: true,
    accept: (v) => wordsOf(v).some((w) => GIVEN_NAMES.has(w.toLowerCase())),
  },
];

/** Trim titles and document words around a captured name. Returns the offset of what is kept. */
function cleanName(value: string): { value: string; offset: number } | undefined {
  const tokens = [...value.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index }));
  const bare = (t: string) => t.replace(/[^\p{L}\p{N}'’-]/gu, '').toLowerCase();
  const skip = (t: string) => {
    const b = bare(t);
    return TITLES.includes(b) || CUT_WORDS.has(b) || ['the', 'and', 'of', 'for'].includes(b);
  };
  let i = 0;
  while (i < tokens.length && skip(tokens[i].text)) i++;
  let j = i;
  while (j < tokens.length && !CUT_WORDS.has(bare(tokens[j].text)) && !TITLES.includes(bare(tokens[j].text))) j++;
  // A company keeps words such as "Property" in the middle of its name.
  const tail = tokens.at(-1);
  if (tail && NAME_STOPWORDS.has(bare(tail.text)) && !CUT_WORDS.has(bare(tail.text)) && !TITLES.includes(bare(tail.text))) j = tokens.length;
  if (i >= j) return undefined;
  const start = tokens[i].at;
  const last = tokens[j - 1];
  const out = value.slice(start, last.at + last.text.length).replace(/['’](?:s)?$/u, '').replace(/[,;:]+$/, '');
  return isGenericPhrase(out) ? undefined : { value: out, offset: start };
}

/** Words that, filling a whole line in capitals, are a heading. None is a likely name, so "Grant" is not here. */
const HEADING_WORDS: ReadonlySet<string> = new Set(
  'terms conditions covenants particulars recitals execution schedule details description obligations definitions and of the'.split(' '),
);

/** A name never runs on into a heading made only of known heading words, such as "TERMS AND CONDITIONS". */
function cutAtHeading(value: string, text: string, start: number): string {
  for (const m of value.matchAll(/[ \t]*\r?\n[ \t]*/g)) {
    const line = text.slice(start + m.index + m[0].length).split(/\r?\n/, 1)[0].trim();
    const words = wordsOf(line);
    if (words.length > 0 && line === line.toUpperCase() && words.every((w) => HEADING_WORDS.has(w.toLowerCase()))) return value.slice(0, m.index);
  }
  return value;
}

/**
 * "Babatunde Okafor and Palmview Ltd" is a person and a company. Both parts stay masked.
 * "Okafor and Sons Ltd" is one company.
 */
function splitParties(value: string): { type: EntityType; value: string; offset: number }[] {
  for (const m of value.matchAll(/\s+and\s+/g)) {
    const left = value.slice(0, m.index);
    const at = m.index + m[0].length;
    const right = value.slice(at);
    const words = wordsOf(left);
    const person = words.length > 1 && words.some((w) => GIVEN_NAMES.has(w.toLowerCase())) && !words.some((w) => SUFFIXES.includes(w.toLowerCase()));
    if (person && !isGenericPhrase(right)) {
      return [{ type: 'PERSON', value: left, offset: 0 }, ...splitParties(right).map((p) => ({ ...p, offset: p.offset + at }))];
    }
  }
  return [{ type: 'COMPANY', value, offset: 0 }];
}

/** Deterministic detection. Matches never cross a bracketed token. */
export function detect(text: string): RuleMatch[] {
  const found: (RuleMatch & { order: number })[] = [];
  RULES.forEach((rule, order) => {
    for (const m of text.matchAll(rule.re)) {
      const group = m[1] !== undefined ? 1 : 0;
      let value = m[group];
      let start = m.indices![group]![0];
      if (rule.name) {
        value = cutAtHeading(value, text, start);
        const c = cleanName(value);
        if (!c) continue;
        value = c.value;
        start += c.offset;
      }
      const trimmed = value.replace(/[\s.,;:/-]+$/, '');
      if (!trimmed) continue;
      if (rule.accept && !rule.accept(trimmed, text, start)) continue;
      // Skip anything inside a token such as [PLOT_REF_01].
      const open = text.lastIndexOf('[', start);
      if (open !== -1 && /^\[[A-Z_]+_\d+\]/.test(text.slice(open)) && text.indexOf(']', open) >= start) continue;
      const parts = rule.type === 'COMPANY' ? splitParties(trimmed) : [{ type: rule.type, value: trimmed, offset: 0 }];
      for (const p of parts) {
        found.push({
          type: p.type,
          value: p.value,
          start: start + p.offset,
          end: start + p.offset + p.value.length,
          confidence: rule.confidence,
          order,
          ...(rule.claimant ? { claimant: true } : {}),
        });
      }
    }
  });
  // Longest first, then most confident. A shorter match that only partly overlaps is
  // kept, so its remainder is still masked.
  found.sort((a, b) => b.end - b.start - (a.end - a.start) || b.confidence - a.confidence || a.order - b.order);
  const kept: typeof found = [];
  for (const f of found) {
    const same = kept.find((k) => k.start <= f.start && k.end >= f.end);
    if (same) {
      if (f.claimant && same.start === f.start && same.end === f.end) same.claimant = true;
      continue;
    }
    kept.push(f);
  }
  return kept.sort((a, b) => a.start - b.start).map(({ order: _order, ...match }) => match);
}
