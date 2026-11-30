// Shapes used by the original parser and maths until the valuation upgrade replaces them.
import type { Maturity } from './contract';

export interface InventoryItem {
  claimantToken: string;
  kind: 'TREE' | 'CROP' | 'STRUCTURE' | 'OTHER';
  name: string;
  count?: number;
  maturity?: Maturity;
  areaSqm?: number;
}

export interface LegacyInventory {
  claimants: { token: string; plotSizeHa?: number; beaconTokens: string[] }[];
  items: InventoryItem[];
  unparsedLines: string[];
}

export interface LegacyLine {
  claimantToken: string;
  description: string;
  quantity: number;
  unitRateKobo: number;
  factor: number;
  amountKobo: number;
}

export interface LegacyCompensation {
  lines: LegacyLine[];
  totalsByClaimant: Record<string, number>;
  grandTotalKobo: number;
  rateTableName: string;
}
