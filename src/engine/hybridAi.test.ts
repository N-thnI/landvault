import { initializeApp } from 'firebase/app';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MaskedText } from './contract';
import { BLOCKED_ENDPOINT, CloudOnly, OnDeviceOnly, OnDeviceUnavailableError, PreferOnDevice, readModelStatus } from './hybridAi';

const app = initializeApp({ apiKey: 'fake', projectId: 'fake', appId: 'fake' }, 'hybrid-test');
const ai = getAI(app, { backend: new GoogleAIBackend() });
const fetchSpy = vi.fn(async () => {
  throw new Error('network blocked in tests');
});

beforeEach(() => {
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchSpy.mockClear();
});

describe('OnDeviceOnly', () => {
  for (const status of ['missing', 'unavailable', 'downloadable', 'downloading', 'throws']) {
    it(`makes no network request when the model is ${status}`, async () => {
      if (status !== 'missing') {
        vi.stubGlobal('LanguageModel', {
          availability: async () => {
            if (status === 'throws') throw new Error('x');
            return status;
          },
        });
      }
      await expect(new OnDeviceOnly(ai).generate('Chief Emeka Okafor')).rejects.toBeInstanceOf(
        OnDeviceUnavailableError,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  }

  it('rejects a download when the browser has no model API', async () => {
    await expect(new OnDeviceOnly(ai).download()).rejects.toBeInstanceOf(OnDeviceUnavailableError);
  });

  it('reports ready only when the model is available', async () => {
    expect(await readModelStatus()).toBe('unavailable');
    vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
    expect(await readModelStatus()).toBe('ready');
  });
});

describe('type guard', () => {
  it('does not let a raw string reach the cloud model', () => {
    const cloud = new CloudOnly(ai, 'any-model');
    // @ts-expect-error raw strings are not MaskedText
    const call = () => cloud.generate('Chief Emeka Okafor');
    expect(call).toBeTypeOf('function');
  });
});

describe('blocked endpoint', () => {
  // The model API passes the readiness check, then disappears before the SDK call.
  beforeEach(() => {
    vi.stubGlobal('LanguageModel', {
      availability: async () => {
        vi.stubGlobal('LanguageModel', undefined);
        return 'available';
      },
    });
  });

  for (const [name, call] of [
    ['OnDeviceOnly', () => new OnDeviceOnly(ai).generate('raw')],
    ['PreferOnDevice', () => new PreferOnDevice(ai).generate('masked' as MaskedText)],
  ] as const) {
    it(`${name} can only reach an unroutable host`, async () => {
      await expect(call()).rejects.toThrow();
      for (const [url] of fetchSpy.mock.calls as unknown as [unknown][]) {
        expect(new URL(String(url)).origin).toBe(BLOCKED_ENDPOINT);
      }
      expect(fetchSpy).toHaveBeenCalled();
    });
  }
});
