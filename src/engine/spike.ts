// Dev-only page (spike.html). Not part of the production build.
import { initializeApp } from 'firebase/app';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { CLOUD_MODEL, getFirebase, isFirebaseConfigured } from '../firebase';
import type { MaskedText } from './contract';
import { BLOCKED_ENDPOINT, CloudOnly, OnDeviceOnly, readModelStatus } from './hybridAi';

const out = document.getElementById('out')!;
const log = (line: string) => {
  out.textContent += line + '\n';
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const fakeAi = getAI(initializeApp({ apiKey: 'fake', projectId: 'fake', appId: 'fake' }, 'probe'), {
  backend: new GoogleAIBackend(),
});

/** Which host does the SDK call in ONLY_ON_DEVICE mode when LanguageModel is missing? */
async function probe(label: string, run: () => Promise<unknown>): Promise<void> {
  const hosts: string[] = [];
  const realFetch = window.fetch;
  const saved = Object.getOwnPropertyDescriptor(window, 'LanguageModel');
  Reflect.deleteProperty(window, 'LanguageModel');
  window.fetch = async (input) => {
    hosts.push(new URL(input instanceof Request ? input.url : String(input)).host);
    throw new Error('blocked by probe');
  };
  let result = 'resolved';
  try {
    await run();
  } catch (e) {
    result = `threw: ${message(e).slice(0, 90)}`;
  } finally {
    window.fetch = realFetch;
    if (saved) Object.defineProperty(window, 'LanguageModel', saved);
  }
  log(`${label}: requests=${hosts.join(',') || 'none'}; ${result}`);
}

async function main(): Promise<void> {
  log(`LanguageModel in window: ${'LanguageModel' in window}`);
  const params = { mode: InferenceMode.ONLY_ON_DEVICE };
  await probe('SDK ONLY_ON_DEVICE, unguarded', () => getGenerativeModel(fakeAi, params).generateContent('x'));
  await probe('SDK ONLY_ON_DEVICE, blocked endpoint', () =>
    getGenerativeModel(fakeAi, params, { baseUrl: BLOCKED_ENDPOINT }).generateContent('x'),
  );
  await probe('LandVault OnDeviceOnly', () => new OnDeviceOnly(fakeAi).generate('x'));
  log(`model status: ${await readModelStatus()}; Firebase configured: ${isFirebaseConfigured()}`);
}

const on = (id: string, run: () => Promise<string>) =>
  document.getElementById(id)!.addEventListener('click', () => {
    run().then(log, (e: unknown) => log(`${id} failed: ${message(e)}`));
  });

on('download', async () => {
  await new OnDeviceOnly(fakeAi).download((f) => log(`download ${Math.round(f * 100)}%`));
  return `model status: ${await readModelStatus()}`;
});
on('device', async () => {
  const r = await new OnDeviceOnly(fakeAi).generate('Reply with the word ready.');
  return `${r.backend}: ${r.text}`;
});
on('cloud', async () => {
  // Fixed test prompt with no personal data.
  const r = await new CloudOnly(getFirebase().ai, CLOUD_MODEL).generate('Reply with the word ready.' as MaskedText);
  return `${r.backend}: ${r.text}`;
});

main().then(
  () => log('probe done'),
  (e: unknown) => log(`probe failed: ${message(e)}`),
);
