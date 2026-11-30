// src/engine/contract.ts — shared between Track A and Track B. Change only by agreement.

export type Mode = 'FIELD' | 'OFFICE';

export type EntityType =
  | 'PERSON' | 'COMPANY' | 'PHONE' | 'EMAIL' | 'ACCOUNT' | 'BVN_NIN'
  | 'GPS' | 'BEACON' | 'PLOT_REF' | 'TITLE_REF' | 'ADDRESS' | 'OTHER';

export type DetectionSource = 'RULES' | 'ON_DEVICE' | 'USER';

export interface Entity {
  id: string;
  type: EntityType;
  value: string;          // real value — UI may display it locally, never sends it
  token: string;          // e.g. "[CLAIMANT_01]"
  source: DetectionSource;
  occurrences: number;
  allowed: boolean;       // true = user chose "Unmask everywhere"
}

export type MaskedText = string & { readonly __brand: 'MaskedText' };

export interface VaultState {
  maskedText: MaskedText;
  entities: Entity[];
}

export interface ParsedFile {
  fileName: string;
  kind: 'pdf' | 'docx' | 'txt';
  text: string;
  scanned: boolean;       // true = no text layer; UI shows "OCR coming next"
}

export type LandUse = 'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'MIXED';
export type BuildingType = 'BUNGALOW' | 'DUPLEX_STOREY' | 'SHOP_STALL' | 'FENCE_GATEHOUSE' | 'FARM_STORE';
export type WallType = 'SANDCRETE_PLASTERED' | 'SANDCRETE_UNPLASTERED' | 'MUD_ADOBE' | 'TIMBER_ZINC';
export type RoofType = 'LONG_SPAN_ALUMINIUM' | 'CORRUGATED_ZINC' | 'ASBESTOS' | 'CONCRETE_SLAB';
export type CeilingType = 'POP' | 'PVC' | 'ASBESTOS' | 'PLYWOOD' | 'NONE';
export type FloorType = 'TILES' | 'TERRAZZO' | 'CEMENT_SCREED' | 'BARE_EARTH';
export type OpeningsType = 'STEEL_AND_ALUMINIUM' | 'FLUSH_WOOD_AND_LOUVRES' | 'TIMBER_SHUTTERS';
export type Condition = 'GOOD' | 'FAIR' | 'DILAPIDATED';
export type TreeSpecies = 'OIL_PALM' | 'COCOA' | 'RUBBER' | 'MANGO' | 'CITRUS' | 'KOLANUT' | 'TIMBER' | 'PLANTAIN_BANANA';
export type CropType = 'CASSAVA' | 'YAM' | 'MAIZE' | 'RICE' | 'COCOYAM' | 'VEGETABLES_PEPPER';
export type CropUnit = 'HECTARES' | 'STANDS';

export interface Building {
  id: string;
  buildingType: BuildingType;
  floorAreaSqm: number;
  wall: WallType; roof: RoofType; ceiling: CeilingType; floor: FloorType; openings: OpeningsType;
  condition: Condition;
}
export interface EconomicTree { id: string; species: TreeSpecies; count: number; maturity: Maturity }
export interface EconomicCrop { id: string; crop: CropType; quantity: number; unit: CropUnit; maturity: Maturity }

export interface ClaimantInput {
  id: string;
  name: string;                 // real — masked on-device
  phone?: string;
  familyOrCommunity?: string;
  plotNumber?: string;
  beaconIds: string[];
  gps?: string;
  landAreaSqm?: number;
  landUse?: LandUse;
  titleOrTenureNote?: string;
  buildings: Building[];
  trees: EconomicTree[];
  crops: EconomicCrop[];
  notes: string;                // shorthand notepad for this claimant
}

export interface FieldFormInput { claimants: ClaimantInput[] }

export type Maturity = 'SEEDLING' | 'IMMATURE' | 'MATURE';

export interface FieldInventory {
  claimants: {
    token: string;              // e.g. "[CLAIMANT_01]"
    landAreaSqm?: number;
    landUse?: LandUse;
    plotToken?: string; gpsToken?: string; beaconTokens: string[];
    buildings: Building[]; trees: EconomicTree[]; crops: EconomicCrop[];
  }[];
  unparsedLines: { claimantToken: string; line: string }[];
}

export interface CompensationLine {
  claimantToken: string;
  category: 'BUILDING' | 'TREE' | 'CROP';
  description: string;          // e.g. "Bungalow 120 sqm · plastered sandcrete · long-span · good"
  quantity: number;
  unit: 'SQM' | 'STANDS' | 'HECTARES';
  unitRateKobo: number;
  factor: number;               // spec × condition, or maturity
  amountKobo: number;
}

export interface CompensationResult {
  lines: CompensationLine[];
  byClaimant: Record<string, { buildingsKobo: number; treesKobo: number; cropsKobo: number; totalKobo: number }>;
  totalsByClaimant: Record<string, number>; // kept for backward compatibility
  grandTotalKobo: number;
  rateTableName: string;        // "SAMPLE RATES — Not an official statutory schedule"
}

export interface ChecklistItem {
  id: string;
  label: string;
  severity: 'info' | 'warning' | 'missing';
  claimantToken?: string;       // e.g. density warning or missing beacon for one claimant
}

export interface ClauseInfo { id: string; title: string; summary: string }

export interface LockResult {
  mode: Mode;
  vault: VaultState;
  checklist: ChecklistItem[];
  inventory?: FieldInventory;          // FIELD
  compensation?: CompensationResult;   // FIELD
  clauses?: ClauseInfo[];              // OFFICE
  usedRulesOnly: boolean;              // true when Gemini Nano was unavailable
}

export interface LeakScanResult {
  ok: boolean;                                   // false = sending blocked
  leaks: { value: string; reason: string }[];
  allowedUnmasked: string[];                     // values the user chose to send unmasked
}

export interface PayloadPreview {
  payloadJson: string;    // exactly what will be sent
  bytes: number;
  entityCounts: Partial<Record<EntityType, number>>;
  scan: LeakScanResult;
}

export interface FieldAuditReport {
  kind: 'FIELD';
  summary: string;
  claimantFlags: { claimantToken: string; flags: string[] }[];
  recommendations: string[];
}

export interface OfficeAuditReport {
  kind: 'OFFICE';
  documentType: string;
  summary: string;
  clauses: { title: string; risk: 'LOW' | 'MEDIUM' | 'HIGH'; issue: string; suggestedRedline?: string }[];
  missingClauses: string[];
}

export type AuditReport = FieldAuditReport | OfficeAuditReport;

export type AuditOutcome =
  | { status: 'done'; report: AuditReport }
  | { status: 'queued'; jobId: string }
  | { status: 'blocked'; scan: LeakScanResult };

export type Backend = 'ON_DEVICE' | 'CLOUD' | 'RULES';

export interface TelemetryEvent {
  id: string;
  at: number;
  task: 'MASK' | 'STRUCTURE_FIELD' | 'IDENTIFY_CLAUSES' | 'CHECKLIST' | 'CLOUD_AUDIT';
  modeRequested: 'ONLY_ON_DEVICE' | 'PREFER_ON_DEVICE' | 'ONLY_IN_CLOUD' | 'NONE';
  backendUsed: Backend;
  latencyMs: number;
  offline: boolean;
  payloadBytes: number;
  ok: boolean;
}

export interface PrivacyCounters {
  rawFilesSent: 0;        // always 0 by design
  entitiesMasked: number;
  cloudCalls: number;
  maskedBytesSent: number;
}

export type ModelStatus = 'checking' | 'ready' | 'downloadable' | 'downloading' | 'unavailable';

export interface QueuedJob { id: string; mode: Mode; createdAt: number }

export interface LandVaultEngine {
  // On-device model
  getModelStatus(): Promise<ModelStatus>;
  enableOnDeviceModel(onProgress?: (pct: number) => void): Promise<void>; // call from a click handler

  // Input
  parseFile(file: File): Promise<ParsedFile>;

  // Step 1 — lock locally
  lockLocally(input: { mode: Mode; text?: string; fieldForm?: FieldFormInput }): Promise<LockResult>;

  // Column 2 — manual masking
  maskSelection(value: string, type: EntityType): VaultState;
  unmaskEverywhere(entityId: string): VaultState;
  remask(entityId: string): VaultState;

  // Step 2 — preview & send
  buildPayloadPreview(): PayloadPreview;
  runCloudAudit(): Promise<AuditOutcome>;

  // Step 3 — restore
  rehydrateText(text: string): string;
  rehydrateReport(report: AuditReport): AuditReport;

  // Offline
  setSimulatedOffline(on: boolean): void;
  isOffline(): boolean;
  subscribeOffline(cb: (offline: boolean) => void): () => void;
  subscribeQueue(cb: (jobs: QueuedJob[]) => void): () => void;
  subscribeCompletedJobs(cb: (jobId: string, outcome: AuditOutcome) => void): () => void;

  // Telemetry
  subscribeTelemetry(cb: (e: TelemetryEvent) => void): () => void;
  getCounters(): PrivacyCounters;

  // Field schedule
  exportExcel(opts: { view: 'REAL' | 'MASKED' }): Promise<{ blob: Blob; fileName: string }>;
  getShorthandTips(): string[];   // examples for the "Notepad tips" popover

  // Session
  reset(): void;
}
