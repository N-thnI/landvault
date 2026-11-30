import { SAMPLE_RATES } from '../data/sampleRates';
import type {
  BuildingType, CeilingType, Condition, CropType, FloorType, Maturity, OpeningsType, RoofType, TreeSpecies, WallType,
} from './contract';

/** Display names for the schedule and the Excel sheets. */
export const LABELS: {
  buildingType: Record<BuildingType, string>;
  wall: Record<WallType, string>;
  roof: Record<RoofType, string>;
  ceiling: Record<CeilingType, string>;
  floor: Record<FloorType, string>;
  openings: Record<OpeningsType, string>;
  condition: Record<Condition, string>;
  tree: Record<TreeSpecies, string>;
  crop: Record<CropType, string>;
  maturity: Record<Maturity, string>;
} = {
  buildingType: {
    BUNGALOW: 'Bungalow',
    DUPLEX_STOREY: 'Duplex / storey building',
    SHOP_STALL: 'Shop / commercial stall',
    FENCE_GATEHOUSE: 'Perimeter fence / gatehouse',
    FARM_STORE: 'Farm store / barn',
  },
  wall: {
    SANDCRETE_PLASTERED: 'Plastered sandcrete',
    SANDCRETE_UNPLASTERED: 'Unplastered sandcrete',
    MUD_ADOBE: 'Mud / adobe',
    TIMBER_ZINC: 'Timber / zinc sheet',
  },
  roof: {
    LONG_SPAN_ALUMINIUM: 'Long-span aluminium',
    CORRUGATED_ZINC: 'Corrugated zinc',
    ASBESTOS: 'Asbestos roof',
    CONCRETE_SLAB: 'Concrete slab',
  },
  ceiling: { POP: 'POP ceiling', PVC: 'PVC ceiling', ASBESTOS: 'Asbestos ceiling', PLYWOOD: 'Plywood ceiling', NONE: 'No ceiling' },
  floor: { TILES: 'Tiled floor', TERRAZZO: 'Terrazzo floor', CEMENT_SCREED: 'Cement screed floor', BARE_EARTH: 'Bare earth floor' },
  openings: {
    STEEL_AND_ALUMINIUM: 'Steel doors and aluminium windows',
    FLUSH_WOOD_AND_LOUVRES: 'Flush wooden doors and louvres',
    TIMBER_SHUTTERS: 'Timber shutters',
  },
  condition: { GOOD: 'Good', FAIR: 'Fair', DILAPIDATED: 'Dilapidated' },
  tree: {
    OIL_PALM: 'Oil palm',
    COCOA: 'Cocoa',
    RUBBER: 'Rubber',
    MANGO: 'Mango',
    CITRUS: 'Citrus / orange',
    KOLANUT: 'Kolanut',
    TIMBER: 'Timber (iroko / mahogany)',
    PLANTAIN_BANANA: 'Plantain / banana',
  },
  crop: {
    CASSAVA: 'Cassava',
    YAM: 'Yam',
    MAIZE: 'Maize',
    RICE: 'Rice',
    COCOYAM: 'Cocoyam',
    VEGETABLES_PEPPER: 'Vegetables / pepper',
  },
  maturity: { SEEDLING: 'Seedling', IMMATURE: 'Immature', MATURE: 'Mature' },
};

/**
 * Whole strings the app writes into a payload. They hold no user data, so they are neither
 * masked nor reported as leaks, even when a claimant is called Field or Mango.
 */
export const VOCABULARY: ReadonlySet<string> = new Set([
  ...Object.values(LABELS).flatMap((group) => Object.keys(group)),
  ...['FIELD', 'OFFICE', 'AGRICULTURAL', 'RESIDENTIAL', 'COMMERCIAL', 'MIXED', 'HECTARES', 'STANDS', 'SQM', 'BUILDING', 'TREE', 'CROP'],
  ...['info', 'warning', 'missing', SAMPLE_RATES.name],
  ...['mode', 'inventory', 'compensation', 'checklist', 'document', 'clauses', 'claimants', 'unparsedLines', 'token', 'claimantToken', 'line', 'lines'],
  ...['landAreaSqm', 'landUse', 'plotToken', 'gpsToken', 'beaconTokens', 'buildings', 'trees', 'crops', 'buildingType', 'floorAreaSqm', 'wall', 'roof'],
  ...['ceiling', 'floor', 'openings', 'condition', 'species', 'count', 'maturity', 'crop', 'quantity', 'unit', 'category', 'description', 'unitRateKobo'],
  ...['factor', 'amountKobo', 'byClaimant', 'buildingsKobo', 'treesKobo', 'cropsKobo', 'totalKobo', 'totalsByClaimant', 'grandTotalKobo', 'rateTableName'],
  ...['label', 'severity', 'title', 'summary', 'report', 'createdAt', 'kind', 'claimantFlags', 'flags', 'recommendations', 'documentType', 'missingClauses'],
  ...['risk', 'issue', 'suggestedRedline', 'LOW', 'MEDIUM', 'HIGH'],
]);
