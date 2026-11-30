import type {
  BuildingType, CeilingType, Condition, CropType, FloorType, Maturity, OpeningsType, RoofType, TreeSpecies, WallType,
} from '../engine/contract';

export interface RateTable {
  name: string;
  building: {
    baseRatePerSqm: Record<BuildingType, number>;
    wall: Record<WallType, number>;
    roof: Record<RoofType, number>;
    ceiling: Record<CeilingType, number>;
    floor: Record<FloorType, number>;
    openings: Record<OpeningsType, number>;
    condition: Record<Condition, number>;
  };
  treePerStand: Record<TreeSpecies, number>;
  cropPerHectare: Record<CropType, number>;
  cropPerStand: Record<CropType, number>;
  maturity: Record<Maturity, number>;
  /** Sample maximum stands per hectare. Above this the checklist asks for a recount. */
  maxStandsPerHectare: { trees: Record<TreeSpecies, number>; crops: Record<CropType, number> };
}

const naira = (n: number) => n * 100;

/**
 * Invented figures for the demo, in integer kobo. Real projects load the official
 * schedule. Multipliers have at most two decimals.
 */
export const SAMPLE_RATES: RateTable = {
  name: 'SAMPLE RATES — Not an official statutory schedule',
  building: {
    baseRatePerSqm: {
      BUNGALOW: naira(85_000),
      DUPLEX_STOREY: naira(120_000),
      SHOP_STALL: naira(60_000),
      FENCE_GATEHOUSE: naira(25_000),
      FARM_STORE: naira(35_000),
    },
    wall: { SANDCRETE_PLASTERED: 1, SANDCRETE_UNPLASTERED: 0.85, MUD_ADOBE: 0.55, TIMBER_ZINC: 0.45 },
    roof: { LONG_SPAN_ALUMINIUM: 1, CORRUGATED_ZINC: 0.85, ASBESTOS: 0.75, CONCRETE_SLAB: 1.15 },
    ceiling: { POP: 1.05, PVC: 1, ASBESTOS: 0.9, PLYWOOD: 0.9, NONE: 0.8 },
    floor: { TILES: 1.05, TERRAZZO: 1, CEMENT_SCREED: 0.9, BARE_EARTH: 0.7 },
    openings: { STEEL_AND_ALUMINIUM: 1.05, FLUSH_WOOD_AND_LOUVRES: 0.95, TIMBER_SHUTTERS: 0.8 },
    condition: { GOOD: 1, FAIR: 0.75, DILAPIDATED: 0.45 },
  },
  treePerStand: {
    OIL_PALM: naira(15_000),
    COCOA: naira(12_000),
    RUBBER: naira(13_000),
    MANGO: naira(10_000),
    CITRUS: naira(9_000),
    KOLANUT: naira(14_000),
    TIMBER: naira(30_000),
    PLANTAIN_BANANA: naira(2_500),
  },
  cropPerHectare: {
    CASSAVA: naira(1_500_000),
    YAM: naira(3_000_000),
    MAIZE: naira(1_200_000),
    RICE: naira(1_800_000),
    COCOYAM: naira(1_600_000),
    VEGETABLES_PEPPER: naira(2_000_000),
  },
  cropPerStand: {
    CASSAVA: naira(500),
    YAM: naira(1_200),
    MAIZE: naira(150),
    RICE: naira(50),
    COCOYAM: naira(400),
    VEGETABLES_PEPPER: naira(200),
  },
  maturity: { SEEDLING: 0.25, IMMATURE: 0.6, MATURE: 1 },
  maxStandsPerHectare: {
    trees: { OIL_PALM: 160, COCOA: 500, RUBBER: 550, MANGO: 150, CITRUS: 350, KOLANUT: 250, TIMBER: 400, PLANTAIN_BANANA: 2_000 },
    crops: { CASSAVA: 12_000, YAM: 10_000, MAIZE: 60_000, RICE: 250_000, COCOYAM: 20_000, VEGETABLES_PEPPER: 40_000 },
  },
};
