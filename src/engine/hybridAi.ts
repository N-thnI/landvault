import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type AI,
  type GenerativeModel,
  type Schema,
} from 'firebase/ai';
import type { Backend, MaskedText, ModelStatus } from './contract';

/**
 * Safety note: the SDK (checked in firebase 13.4.0) only builds its on-device
 * adapter when `LanguageModel` exists. Without it, even ONLY_ON_DEVICE is sent
 * to the cloud. Three guards keep raw text local:
 *  1. raw text goes only to OnDeviceOnly, whose model is private;
 *  2. OnDeviceOnly refuses unless Nano reports "available";
 *  3. its SDK endpoint is an unroutable host, so a cloud fallback has nowhere to go.
 */
export const BLOCKED_ENDPOINT = 'https://on-device-only.invalid';

interface LanguageModelApi {
  availability(options?: object): Promise<string>;
}

const languageOptions = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

function languageModelApi(): LanguageModelApi | undefined {
  return (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
}

export async function readModelStatus(): Promise<ModelStatus> {
  const api = languageModelApi();
  if (!api) return 'unavailable';
  try {
    const status = await api.availability(languageOptions);
    if (status === 'available') return 'ready';
    if (status === 'downloadable' || status === 'downloading') return status;
  } catch {
    // Treated as unavailable below.
  }
  return 'unavailable';
}

export interface ModelReply {
  text: string;
  backend: Extract<Backend, 'ON_DEVICE' | 'CLOUD'>;
}

export class OnDeviceUnavailableError extends Error {
  constructor() {
    super('On-device AI is not available.');
    this.name = 'OnDeviceUnavailableError';
  }
}

async function generate(model: GenerativeModel, prompt: string): Promise<ModelReply> {
  const { response } = await model.generateContent(prompt);
  return {
    text: response.text(),
    backend: response.inferenceSource === InferenceSource.ON_DEVICE ? 'ON_DEVICE' : 'CLOUD',
  };
}

/** The only class that accepts raw text. */
export class OnDeviceOnly {
  readonly #ai: AI;

  constructor(ai: AI) {
    this.#ai = ai;
  }

  #model(responseConstraint?: object): GenerativeModel {
    return getGenerativeModel(
      this.#ai,
      {
        mode: InferenceMode.ONLY_ON_DEVICE,
        onDeviceParams: {
          createOptions: { ...languageOptions },
          ...(responseConstraint ? { promptOptions: { responseConstraint } } : {}),
        },
      },
      { baseUrl: BLOCKED_ENDPOINT },
    );
  }

  /** Call directly from a click handler: Chrome requires a user gesture. */
  async download(onProgress?: (fraction: number) => void): Promise<void> {
    // With no LanguageModel the SDK call would silently do nothing.
    if (!languageModelApi()) throw new OnDeviceUnavailableError();
    await this.#model().initializeDeviceModel(onProgress);
  }

  async generate(rawPrompt: string, responseConstraint?: object): Promise<ModelReply> {
    if ((await readModelStatus()) !== 'ready') throw new OnDeviceUnavailableError();
    return generate(this.#model(responseConstraint), rawPrompt);
  }
}

/**
 * PREFER_ON_DEVICE on masked text. Cloud fallback is opt-in: while a document is
 * being locked the user has not reviewed the masking or seen the preview, so the
 * caller must leave it off, and the SDK endpoint is blocked.
 */
export class PreferOnDevice {
  readonly #ai: AI;

  constructor(ai: AI) {
    this.#ai = ai;
  }

  async generate(
    prompt: MaskedText,
    options: { responseConstraint?: object; cloudFallback?: { model: string; offline: boolean } } = {},
  ): Promise<ModelReply> {
    const fallback = options.cloudFallback && !options.cloudFallback.offline ? options.cloudFallback : undefined;
    if (!fallback && (await readModelStatus()) !== 'ready') throw new OnDeviceUnavailableError();
    const model = getGenerativeModel(
      this.#ai,
      {
        mode: InferenceMode.PREFER_ON_DEVICE,
        onDeviceParams: {
          createOptions: { ...languageOptions },
          ...(options.responseConstraint ? { promptOptions: { responseConstraint: options.responseConstraint } } : {}),
        },
        ...(fallback ? { inCloudParams: { model: fallback.model } } : {}),
      },
      fallback ? {} : { baseUrl: BLOCKED_ENDPOINT },
    );
    return generate(model, prompt);
  }
}

/** Reaches the cloud, so it accepts MaskedText only. */
export class CloudOnly {
  readonly #model: GenerativeModel;

  constructor(ai: AI, modelName: string, options: { systemInstruction?: string; responseSchema?: Schema } = {}) {
    this.#model = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelName,
        ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
        ...(options.responseSchema
          ? { generationConfig: { responseMimeType: 'application/json', responseSchema: options.responseSchema } }
          : {}),
      },
    });
  }

  generate(prompt: MaskedText): Promise<ModelReply> {
    return generate(this.#model, prompt);
  }
}
