import type {
  Backend, BuildingType, CeilingType, Condition, CropType, CropUnit, DetectionSource, EntityType, FloorType, LandUse, Maturity,
  ModelStatus, OpeningsType, RoofType, TelemetryEvent, TreeSpecies, WallType,
} from '../engine/contract';

export const LAND_USE: Record<LandUse, string> = { AGRICULTURAL: 'Agricultural', RESIDENTIAL: 'Residential', COMMERCIAL: 'Commercial', MIXED: 'Mixed' };
export const BUILDING_TYPE: Record<BuildingType, string> = {
  BUNGALOW: 'Bungalow', DUPLEX_STOREY: 'Duplex / storey building', SHOP_STALL: 'Shop / commercial stall',
  FENCE_GATEHOUSE: 'Perimeter fence / gatehouse', FARM_STORE: 'Farm store / barn',
};
export const WALL: Record<WallType, string> = {
  SANDCRETE_PLASTERED: 'Sandcrete block (plastered & painted)', SANDCRETE_UNPLASTERED: 'Sandcrete block (unplastered)',
  MUD_ADOBE: 'Mud / adobe', TIMBER_ZINC: 'Timber / zinc sheet',
};
export const ROOF: Record<RoofType, string> = {
  LONG_SPAN_ALUMINIUM: 'Long-span aluminium', CORRUGATED_ZINC: 'Corrugated zinc', ASBESTOS: 'Asbestos sheet', CONCRETE_SLAB: 'Reinforced concrete slab',
};
export const CEILING: Record<CeilingType, string> = { POP: 'POP', PVC: 'PVC strips', ASBESTOS: 'Asbestos', PLYWOOD: 'Plywood', NONE: 'None (open rafters)' };
export const FLOOR: Record<FloorType, string> = {
  TILES: 'Ceramic / porcelain tiles', TERRAZZO: 'Terrazzo', CEMENT_SCREED: 'Cement screed', BARE_EARTH: 'Bare earth',
};
export const OPENINGS: Record<OpeningsType, string> = {
  STEEL_AND_ALUMINIUM: 'Steel doors & aluminium windows', FLUSH_WOOD_AND_LOUVRES: 'Flush wooden doors & louvres', TIMBER_SHUTTERS: 'Basic timber shutters',
};
export const CONDITION: Record<Condition, string> = { GOOD: 'Good', FAIR: 'Fair', DILAPIDATED: 'Dilapidated' };
export const TREE: Record<TreeSpecies, string> = {
  OIL_PALM: 'Oil palm', COCOA: 'Cocoa', RUBBER: 'Rubber', MANGO: 'Mango', CITRUS: 'Citrus / orange', KOLANUT: 'Kolanut',
  TIMBER: 'Timber (iroko / mahogany)', PLANTAIN_BANANA: 'Plantain / banana stand',
};
export const CROP: Record<CropType, string> = {
  CASSAVA: 'Cassava', YAM: 'Yam', MAIZE: 'Maize', RICE: 'Rice', COCOYAM: 'Cocoyam', VEGETABLES_PEPPER: 'Vegetables / pepper',
};
export const UNIT: Record<CropUnit, string> = { HECTARES: 'Hectares', STANDS: 'Stands' };
export const MATURITY: Record<Maturity, string> = { SEEDLING: 'Seedling', IMMATURE: 'Immature', MATURE: 'Mature' };
export const LINE_UNIT = { SQM: 'sqm', STANDS: 'stands', HECTARES: 'ha' } as const;

export const ENTITY: Record<EntityType, string> = {
  PERSON: 'Person', COMPANY: 'Company', PHONE: 'Phone', EMAIL: 'Email', ACCOUNT: 'Bank account', BVN_NIN: 'BVN / NIN', GPS: 'GPS',
  BEACON: 'Beacon', PLOT_REF: 'Plot', TITLE_REF: 'Title / plan ref', ADDRESS: 'Place or address', OTHER: 'Other',
};
export const SOURCE: Record<DetectionSource, string> = { RULES: 'Rules', ON_DEVICE: 'On-device AI', USER: 'You' };
export const BACKEND: Record<Backend, string> = { ON_DEVICE: 'Local brain — on device', CLOUD: 'Cloud brain — masked data only', RULES: 'Rules' };
export const TASK: Record<TelemetryEvent['task'], string> = {
  MASK: 'Mask names and places', STRUCTURE_FIELD: 'Structure field notes', IDENTIFY_CLAUSES: 'Identify clauses', CHECKLIST: 'Missing-items check', CLOUD_AUDIT: 'Cloud audit',
};
export const MODEL: Record<ModelStatus, string> = {
  checking: 'Checking on-device AI', ready: 'On-device AI ready', downloadable: 'On-device AI not downloaded', downloading: 'Downloading on-device AI',
  unavailable: 'Rules + manual masking',
};

export const DRAFT = 'DRAFT — For Professional Review & Signature by a Registered Estate Surveyor & Valuer';
export const SAMPLE_BADGE = 'SAMPLE RATES — Not an official statutory schedule';

const nairaFormat = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const naira = (kobo: number) => `₦${nairaFormat.format(kobo / 100)}`;
export const number = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 4 });
/** Unrounded, so a reviewer can multiply it out. */
export const factor = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 12 });
export const bytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const TOKEN_TONES: [RegExp, string][] = [
  [/^\[(CLAIMANT|PERSON)/, 'bg-teal-100 text-teal-900 ring-teal-300'],
  [/^\[COMPANY/, 'bg-indigo-100 text-indigo-900 ring-indigo-300'],
  [/^\[(COMMUNITY|ADDRESS)/, 'bg-emerald-100 text-emerald-900 ring-emerald-300'],
  [/^\[(PHONE|EMAIL)/, 'bg-sky-100 text-sky-900 ring-sky-300'],
  [/^\[(ACCOUNT|BANK|BVN|ID)/, 'bg-rose-100 text-rose-900 ring-rose-300'],
  [/^\[GPS/, 'bg-violet-100 text-violet-900 ring-violet-300'],
  [/^\[(BEACON|PLOT|TITLE)/, 'bg-amber-100 text-amber-900 ring-amber-300'],
];
export const tokenTone = (token: string) => TOKEN_TONES.find(([re]) => re.test(token))?.[1] ?? 'bg-slate-200 text-slate-900 ring-slate-300';
