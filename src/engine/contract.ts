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

export interface FieldFormInput {
  claimants: { name: string; phone?: string; plotSizeHa?: number; beacons?: string; gps?: string }[];
  notes: string;          // shorthand notepad, e.g. "Cocoa: 40 mature"
}

export type Maturity = 'SEEDLING' | 'IMMATURE' | 'MATURE';

export interface InventoryItem {
  claimantToken: string;
  kind: 'TREE' | 'CROP' | 'STRUCTURE' | 'OTHER';
  name: string;           // "Cocoa", "Bungalow"
  count?: number;
  maturity?: Maturity;
  areaSqm?: number;
}

export interface FieldInventory {
  claimants: { token: string; plotSizeHa?: number; beaconTokens: string[] }[];
  items: InventoryItem[];
  unparsedLines: string[];
}

export interface CompensationLine {
  claimantToken: string;
  description: string;
  quantity: number;
  unitRateKobo: number;
  factor: number;
  amountKobo: number;
}

export interface CompensationResult {
  lines: CompensationLine[];
  totalsByClaimant: Record<string, number>; // kobo
  grandTotalKobo: number;
  rateTableName: string;  // shown with a SAMPLE RATES badge
}

export interface ChecklistItem {
  id: string;
  label: string;
  severity: 'info' | 'warning' | 'missing';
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

  // Session
  reset(): void;
}
