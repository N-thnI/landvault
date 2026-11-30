import type { Building, CropType, EconomicCrop, EconomicTree, Maturity, TreeSpecies } from './contract';
import { building as buildingSchema } from './schemas';

/** Examples for the "Notepad tips" popover. Every one is tested against the parser. */
export const SHORTHAND_TIPS: readonly string[] = [
  '45 mature oil palm, 20 immature cocoa, 10 mango seedlings',
  'Cocoa: 40 mature, 12 seedlings',
  '0.5ha mature cassava',
  'Yam 200 stands mature',
  'Bungalow 120sqm, plastered sandcrete wall, long-span roof, PVC ceiling, tiled floor, aluminium windows, good condition',
  'Shop 4m x 5m, mud wall, zinc roof, no ceiling, cement floor, timber shutters, fair condition',
  'Beacon SC/1234',
  'Land area 800sqm',
];

const NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const SQM = '(?:sq\\.?\\s*m(?:etres?|eters?)?|m2|m²)';
const num = (s: string) => Number(s.replace(/,/g, ''));
const BEACON_TOKEN = /\[BEACON_\d+\]/g;
const BEACON_LINE = /^(?:beacons?)?(?:\s*(?:nos?|ids?)\.?)?[\s:,&-]*(?:\[BEACON_\d+\](?:[\s,&]|and)*)+\.?$/i;
const AREA_LINE = new RegExp(`^(?:land|plot)\\s*(?:area|size)?\\s*[:=-]?\\s*${NUM}\\s*(ha|hectares?|${SQM})\\.?$`, 'i');

type Plant = { kind: 'TREE'; name: TreeSpecies } | { kind: 'CROP'; name: CropType };
const PLANTS: { plant: Plant; re: RegExp }[] = [
  { plant: { kind: 'TREE', name: 'OIL_PALM' }, re: /\b(?:oil\s*-?palms?|palm\s+trees?|palms?)\b/i },
  { plant: { kind: 'TREE', name: 'COCOA' }, re: /\b(?:cocoa|cacao)s?\b/i },
  { plant: { kind: 'TREE', name: 'RUBBER' }, re: /\brubbers?\b/i },
  { plant: { kind: 'TREE', name: 'MANGO' }, re: /\bmango(?:e?s)?\b/i },
  { plant: { kind: 'TREE', name: 'CITRUS' }, re: /\b(?:citrus|oranges?)\b/i },
  { plant: { kind: 'TREE', name: 'KOLANUT' }, re: /\bkola(?:\s*-?nuts?)?\b/i },
  { plant: { kind: 'TREE', name: 'TIMBER' }, re: /\b(?:iroko|mahogany|timber)s?\b/i },
  { plant: { kind: 'TREE', name: 'PLANTAIN_BANANA' }, re: /\b(?:plantains?|bananas?)\b/i },
  { plant: { kind: 'CROP', name: 'COCOYAM' }, re: /\bcoco\s*-?yams?\b/i },
  { plant: { kind: 'CROP', name: 'CASSAVA' }, re: /\bcassavas?\b/i },
  { plant: { kind: 'CROP', name: 'YAM' }, re: /\byams?\b/i },
  { plant: { kind: 'CROP', name: 'MAIZE' }, re: /\b(?:maize|corn)\b/i },
  { plant: { kind: 'CROP', name: 'RICE' }, re: /\brice\b/i },
  { plant: { kind: 'CROP', name: 'VEGETABLES_PEPPER' }, re: /\b(?:vegetables?|peppers?)\b/i },
];

function maturityOf(s: string): Maturity | undefined {
  const found: Maturity[] = [];
  if (/\b(?:seedlings?|nursery)\b/i.test(s)) found.push('SEEDLING');
  if (/\b(?:immature|imm|young)\b/i.test(s)) found.push('IMMATURE');
  if (/\b(?:mature|matured|mat|fruiting)\b/i.test(s)) found.push('MATURE');
  return found.length === 1 ? found[0] : undefined;
}

interface Items {
  trees: EconomicTree[];
  crops: EconomicCrop[];
  buildings: Building[];
}

const newId = () => crypto.randomUUID();

/** "45 mature oil palm", or undefined when any part of it is unclear. */
function parsePlant(text: string, inherited: Plant | undefined): { plant: Plant; tree?: EconomicTree; crop?: EconomicCrop } | undefined {
  const hit = PLANTS.find((p) => p.re.test(text));
  const plant = hit?.plant ?? inherited;
  if (!plant) return undefined;
  let rest = hit ? text.replace(hit.re, ' ') : text;
  if (PLANTS.some((p) => p.re.test(rest))) return undefined; // two plants in one phrase
  const maturity = maturityOf(rest);
  if (!maturity) return undefined;
  let hectares: number | undefined;
  const area = rest.match(new RegExp(`${NUM}\\s*(ha|hectares?|${SQM})(?![a-z])`, 'i'));
  if (area) {
    hectares = /^h/i.test(area[2]) ? num(area[1]) : num(area[1]) / 10_000;
    rest = rest.replace(area[0], ' ');
  }
  const numbers = [...rest.matchAll(new RegExp(NUM, 'g'))].map((m) => num(m[1]));
  if (numbers.length !== (hectares === undefined ? 1 : 0)) return undefined;
  // Words we don't know ("disputed", "not", "no") mean a person should read the line.
  const left = rest
    .replace(new RegExp(NUM, 'g'), ' ')
    .replace(/\b(?:seedlings?|nursery|immature|imm|young|mature|matured|mat|fruiting|trees?|stands?|stems?|plants?|heaps?|nos|x|of|farm)\b/gi, ' ')
    .replace(/[\s:.()\-–=*×]+/g, '');
  const quantity = hectares ?? numbers[0];
  if (left || !(quantity > 0) || (hectares === undefined && !Number.isInteger(quantity))) return undefined;
  if (plant.kind === 'TREE') {
    // Trees are valued per stand, so an area is not enough.
    return hectares === undefined ? { plant, tree: { id: newId(), species: plant.name, count: quantity, maturity } } : undefined;
  }
  return { plant, crop: { id: newId(), crop: plant.name, quantity, unit: hectares === undefined ? 'STANDS' : 'HECTARES', maturity } };
}

const BUILDING_TYPES: [Building['buildingType'], RegExp][] = [
  ['FARM_STORE', /\b(?:farm\s+store|barn)\b/i],
  ['SHOP_STALL', /\b(?:(?:lock-?up\s+)?shop|(?:commercial\s+|market\s+)?stall|kiosk)\b/i],
  ['FENCE_GATEHOUSE', /\b(?:perimeter\s+fence|fence|gate\s*house)\b/i],
  ['DUPLEX_STOREY', /\b(?:duplex|(?:(?:one|two|three)\s*-?)?store?y\s+building)\b/i],
  ['BUNGALOW', /\bbungalow\b/i],
];

/** Order matters: the more specific phrase is removed before a looser one is tried. */
const SPECS: [keyof Building, string, RegExp][] = [
  ['roof', 'LONG_SPAN_ALUMINIUM', /\blong\s*-?span(?:\s+alumini?um)?(?:\s+roof(?:ing)?)?\b/i],
  ['roof', 'CORRUGATED_ZINC', /\b(?:corrugated(?:\s+(?:zinc|iron))?(?:\s+sheets?)?(?:\s+roof(?:ing)?)?|zinc(?:\s+sheets?)?\s+roof(?:ing)?)\b/i],
  ['roof', 'ASBESTOS', /\basbestos(?:\s+sheets?)?\s+roof(?:ing)?\b/i],
  ['roof', 'CONCRETE_SLAB', /\b(?:(?:reinforced\s+)?concrete\s+(?:slab|roof)(?:\s+roof)?|slab\s+roof)\b/i],
  ['ceiling', 'NONE', /\b(?:no\s+ceiling|without\s+ceiling|open\s+rafters)\b/i],
  ['ceiling', 'ASBESTOS', /\basbestos\s+ceiling\b/i],
  ['ceiling', 'POP', /\bp\.?o\.?p\.?(?:\s+ceiling)?(?![a-z])/i],
  ['ceiling', 'PVC', /\bpvc(?:\s+strips?)?(?:\s+ceiling)?\b/i],
  ['ceiling', 'PLYWOOD', /\bplywood(?:\s+ceiling)?\b/i],
  ['floor', 'TILES', /\b(?:(?:ceramic|porcelain)\s+)?(?:tiled\s+floor(?:ing)?|floor\s+tiles|tiles?d?(?:\s+floor(?:ing)?)?)\b/i],
  ['floor', 'TERRAZZO', /\bterrazzo(?:\s+floor(?:ing)?)?\b/i],
  ['floor', 'CEMENT_SCREED', /\b(?:cement\s+screed(?:\s+floor(?:ing)?)?|screed(?:ed)?(?:\s+floor(?:ing)?)?|cement\s+floor(?:ing)?)\b/i],
  ['floor', 'BARE_EARTH', /\b(?:bare\s+)?earth(?:en)?(?:\s+floor(?:ing)?)?\b/i],
  [
    'openings',
    'STEEL_AND_ALUMINIUM',
    /\b(?:steel(?:\s+security)?\s+doors?\s*(?:and|&|\/)?\s*)?alumini?um(?:\s+sliding)?\s+windows?(?:\s*(?:and|&|\/)\s*steel(?:\s+security)?\s+doors?)?\b/i,
  ],
  [
    'openings',
    'FLUSH_WOOD_AND_LOUVRES',
    /\b(?:flush(?:\s+(?:wooden|wood))?\s+doors?\s*(?:(?:and|&|\/)\s*)?)?louv(?:re|er)s?(?:\s+windows?)?\b/i,
  ],
  ['openings', 'TIMBER_SHUTTERS', /\b(?:basic\s+)?(?:timber|wooden)\s+shutters?\b/i],
  ['wall', 'SANDCRETE_UNPLASTERED', /\bunplastered(?:\s+sandcrete)?(?:\s+blocks?)?(?:\s+walls?)?\b|\bsandcrete(?:\s+blocks?)?(?:\s+walls?)?\s+unplastered\b/i],
  [
    'wall',
    'SANDCRETE_PLASTERED',
    /\bplastered(?:\s+and\s+painted)?(?:\s+sandcrete)?(?:\s+blocks?)?(?:\s+walls?)?\b|\bsandcrete(?:\s+blocks?)?(?:\s+walls?)?\s+plastered(?:\s+and\s+painted)?\b/i,
  ],
  ['wall', 'MUD_ADOBE', /\b(?:mud|adobe)(?:\s+blocks?)?(?:\s+walls?)?\b/i],
  ['wall', 'TIMBER_ZINC', /\b(?:timber\s*\/\s*zinc|timber|zinc)(?:\s+sheets?)?\s+walls?\b/i],
  ['condition', 'DILAPIDATED', /\bdilapidated(?:\s+condition)?\b/i],
  ['condition', 'GOOD', /\bgood(?:\s+condition)?\b/i],
  ['condition', 'FAIR', /\bfair(?:\s+condition)?\b/i],
];

export const mentionsBuilding = (s: string) => BUILDING_TYPES.some(([, re]) => re.test(s));

/** Every spec must be stated. Nothing is assumed. */
function parseBuilding(text: string): Building | undefined {
  let rest = text;
  const types = BUILDING_TYPES.filter(([, re]) => re.test(rest));
  if (types.length !== 1) return undefined;
  rest = rest.replace(types[0][1], ' ');
  const draft: Record<string, unknown> = { id: newId(), buildingType: types[0][0] };
  const sides = rest.match(new RegExp(`${NUM}\\s*m?\\s*[x×*]\\s*${NUM}\\s*m(?![a-z²2])`, 'i'));
  const area = rest.match(new RegExp(`${NUM}\\s*${SQM}(?![a-z])`, 'i'));
  if (Boolean(sides) === Boolean(area)) return undefined;
  if (sides) {
    draft.floorAreaSqm = Math.round(num(sides[1]) * num(sides[2]) * 10_000) / 10_000;
    rest = rest.replace(sides[0], ' ');
  } else if (area) {
    draft.floorAreaSqm = num(area[1]);
    rest = rest.replace(area[0], ' ');
  }
  rest = rest.replace(/\b(?:\d+|one|two|three|four|five)\s*-?\s*(?:bed(?:room)?s?|rooms?)\b/gi, ' ');
  for (const [field, value, re] of SPECS) {
    if (!re.test(rest)) continue;
    if (draft[field] !== undefined) return undefined; // two answers for one spec
    draft[field] = value;
    rest = rest.replace(re, ' ');
  }
  const left = rest.replace(/\b(?:and|with|in)\b/gi, ' ').replace(/[\s:,.()\-–/&]+/g, '');
  const parsed = buildingSchema.safeParse(draft);
  return left || !parsed.success ? undefined : parsed.data;
}

const COMMA = /\s*,(?!\d{3}(?!\d))\s*/; // not the comma in 1,200

function parsePlants(parts: string[]): Items | undefined {
  const out: Items = { trees: [], crops: [], buildings: [] };
  let last: Plant | undefined;
  for (const part of parts.flatMap((p) => p.split(/\s*(?:\+|&|\band\b)\s*/i)).filter(Boolean)) {
    const p = parsePlant(part, last);
    if (!p) return undefined;
    last = p.plant;
    if (p.tree) out.trees.push(p.tree);
    if (p.crop) out.crops.push(p.crop);
  }
  return out.trees.length + out.crops.length > 0 ? out : undefined;
}

/** One statement: a building, or a list of plants, or a building then plants. All of it parses or none does. */
function parseStatement(statement: string): Items | undefined {
  const parts = statement.split(COMMA);
  if (!mentionsBuilding(statement)) return parsePlants(parts);
  for (let i = parts.length; i > 0; i--) {
    const first = parseBuilding(parts.slice(0, i).join(', '));
    if (!first) continue;
    if (i === parts.length) return { trees: [], crops: [], buildings: [first] };
    const rest = parsePlants(parts.slice(i));
    if (rest) return { ...rest, buildings: [first] };
  }
  return undefined;
}

export interface ParsedNotes extends Items {
  beaconTokens: string[];
  landAreaSqm?: number;
  unparsed: string[];
}

/** Deterministic shorthand parser. Needs no model and no network. */
export function parseNotes(notes: string): ParsedNotes {
  const out: ParsedNotes = { trees: [], crops: [], buildings: [], beaconTokens: [], unparsed: [] };
  for (const raw of notes.split(/\r?\n|;/)) {
    const line = raw.trim().replace(/^[-*•]\s*/, '');
    if (!line) continue;
    if (BEACON_LINE.test(line)) {
      out.beaconTokens.push(...(line.match(BEACON_TOKEN) ?? []));
      continue;
    }
    const area = line.match(AREA_LINE);
    const sqm = area ? Math.round((/^h/i.test(area[2]) ? num(area[1]) * 10_000 : num(area[1])) * 100) / 100 : 0;
    if (sqm > 0 && out.landAreaSqm === undefined) {
      out.landAreaSqm = sqm;
      continue;
    }
    const items = parseStatement(line.replace(/\.$/, ''));
    if (!items) {
      out.unparsed.push(line);
      continue;
    }
    out.trees.push(...items.trees);
    out.crops.push(...items.crops);
    out.buildings.push(...items.buildings);
  }
  return out;
}

// "[" also covers any token: a line that names someone may be about their property.
const DOUBT =
  /\b(?:no|not|none|or|never|without|disputes?|disputed|claims?|claimed|formerly|was|were|dead|dying|cut|removed|destroyed|about|approx|roughly|maybe|perhaps|ask|check|confirm|unsure)\b|\?|\[/i;
const numbersIn = (s: string) => (s.match(new RegExp(NUM, 'g')) ?? []).map(num).sort((a, b) => a - b);
const plantsIn = (s: string) =>
  PLANTS.filter((p) => p.re.test(s))
    .map((p) => p.plant.name)
    .sort();

/** Accept a model's rewrite only if it says nothing the surveyor's own line does not say. */
export function acceptRewrite(source: string, rewrite: string): Items | undefined {
  if (DOUBT.test(source) || mentionsBuilding(source)) return undefined;
  const r = parseNotes(rewrite);
  if (r.unparsed.length > 0 || r.buildings.length > 0 || r.beaconTokens.length > 0 || r.landAreaSqm !== undefined) return undefined;
  const items = [...r.trees, ...r.crops];
  if (items.length !== 1) return undefined; // one item per line, so a number can't move between plants
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const units = (s: string) => [/\d\s*(?:ha|hectares?)\b/i.test(s), new RegExp(`\\d\\s*${SQM}`, 'i').test(s)];
  const faithful =
    same(numbersIn(source), numbersIn(rewrite)) &&
    same(plantsIn(source), plantsIn(rewrite)) &&
    same(units(source), units(rewrite)) &&
    maturityOf(source) === items[0].maturity;
  return faithful ? r : undefined;
}
