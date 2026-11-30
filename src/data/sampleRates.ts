export interface Rate {
  name: string;
  kind: 'TREE' | 'CROP' | 'STRUCTURE';
  aliases: string[];
  perUnitKobo?: number;
  perSqmKobo?: number;
}

export interface RateTable {
  name: string;
  /** Percent of the mature rate. */
  maturityPercent: { SEEDLING: number; IMMATURE: number; MATURE: number };
  rates: Rate[];
}

const naira = (n: number) => n * 100;

/** Invented figures for the demo. Real projects load the official schedule. */
export const SAMPLE_RATES: RateTable = {
  name: 'SAMPLE RATES — not an official schedule',
  maturityPercent: { SEEDLING: 25, IMMATURE: 50, MATURE: 100 },
  rates: [
    { name: 'Cocoa', kind: 'TREE', aliases: ['cacao'], perUnitKobo: naira(12_000) },
    { name: 'Oil palm', kind: 'TREE', aliases: ['palm tree', 'palm'], perUnitKobo: naira(15_000) },
    { name: 'Kola nut', kind: 'TREE', aliases: ['kola'], perUnitKobo: naira(14_000) },
    { name: 'Mango', kind: 'TREE', aliases: [], perUnitKobo: naira(10_000) },
    { name: 'Orange', kind: 'TREE', aliases: ['citrus'], perUnitKobo: naira(9_000) },
    { name: 'Coconut', kind: 'TREE', aliases: [], perUnitKobo: naira(11_000) },
    { name: 'Plantain', kind: 'CROP', aliases: [], perUnitKobo: naira(2_500), perSqmKobo: naira(400) },
    { name: 'Banana', kind: 'CROP', aliases: [], perUnitKobo: naira(2_000), perSqmKobo: naira(350) },
    { name: 'Cassava', kind: 'CROP', aliases: [], perUnitKobo: naira(500), perSqmKobo: naira(250) },
    { name: 'Yam', kind: 'CROP', aliases: [], perUnitKobo: naira(1_200), perSqmKobo: naira(500) },
    { name: 'Maize', kind: 'CROP', aliases: ['corn'], perUnitKobo: naira(150), perSqmKobo: naira(150) },
    { name: 'Bungalow', kind: 'STRUCTURE', aliases: ['house'], perSqmKobo: naira(85_000) },
    { name: 'Mud house', kind: 'STRUCTURE', aliases: ['mud building', 'hut'], perSqmKobo: naira(25_000) },
    { name: 'Fence', kind: 'STRUCTURE', aliases: ['fence wall'], perSqmKobo: naira(12_000) },
    { name: 'Shop', kind: 'STRUCTURE', aliases: ['kiosk'], perSqmKobo: naira(60_000) },
    { name: 'Borehole', kind: 'STRUCTURE', aliases: ['bore hole'], perUnitKobo: naira(1_200_000) },
    { name: 'Well', kind: 'STRUCTURE', aliases: ['hand dug well'], perUnitKobo: naira(250_000) },
  ],
};
