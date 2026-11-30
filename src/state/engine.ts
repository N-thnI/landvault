import type { LandVaultEngine } from '../engine/contract';
import { createEngine } from '../engine';
import { createMockEngine } from '../engine/mockEngine';

export const engine: LandVaultEngine = import.meta.env.VITE_USE_MOCK_ENGINE === 'true' ? createMockEngine() : createEngine();
