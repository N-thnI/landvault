import type { LandVaultEngine } from './contract';

function todo(): never {
  throw new Error('not implemented');
}

export function createEngine(): LandVaultEngine {
  return {
    getModelStatus: async () => todo(),
    enableOnDeviceModel: async () => todo(),
    parseFile: async () => todo(),
    lockLocally: async () => todo(),
    maskSelection: todo,
    unmaskEverywhere: todo,
    remask: todo,
    buildPayloadPreview: todo,
    runCloudAudit: async () => todo(),
    rehydrateText: todo,
    rehydrateReport: todo,
    setSimulatedOffline: todo,
    isOffline: todo,
    subscribeOffline: todo,
    subscribeQueue: todo,
    subscribeCompletedJobs: todo,
    subscribeTelemetry: todo,
    getCounters: todo,
    reset: todo,
  };
}
