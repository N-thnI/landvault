import { describe, expect, it } from 'vitest';
import { afterEach, vi } from 'vitest';
import { Telemetry } from './telemetry';
import type { OnDeviceOnly } from './hybridAi';
import { maskEntities } from './tasks/maskEntities';
import { chunk, plausible } from './tasks/maskEntities';

describe('on-device replies', () => {
  const text = 'The Landlord gave the keys to Tamunoibi, who lives\nnext door. (Harbour Crest) agreed.';

  it('keeps whole phrases', () => {
    for (const v of ['Tamunoibi', 'tamunoibi', 'Harbour Crest', 'lives next door']) expect(plausible(v, text)).toBe(true);
  });

  it('drops clipped words and text that is not there', () => {
    for (const v of ['Landlo', 'amunoibi', 'Tamuno', 'Okafor']) expect(plausible(v, text)).toBe(false);
  });

  it('covers every character, with an overlap', () => {
    const long = Array.from({ length: 9000 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    const parts = chunk(long);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.reduce((all, p) => all + p.slice(all ? 300 : 0), '')).toBe(long);
  });
});

describe('field notes', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (values: string[]) =>
    ({ generate: async () => ({ text: JSON.stringify({ entities: values.map((value) => ({ value, type: 'ADDRESS' })) }), backend: 'ON_DEVICE' }) }) as unknown as OnDeviceOnly;

  it('never hides a crop or a quantity from the valuation', async () => {
    vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
    const text = 'cocoa 60 mature; house near Tamunoibi; 25 seedlings';
    const r = await maskEntities(text, reply(['cocoa 60', '25', '25 seedlings', 'Tamunoibi']), new Telemetry(), false, true);
    expect(r.complete).toBe(true);
    expect(r.entities.map((e) => e.value)).toEqual(['Tamunoibi']);
  });

  it('is incomplete when the model fails, so the user is warned', async () => {
    vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
    const broken = { generate: async () => { throw new Error('x'); } } as unknown as OnDeviceOnly;
    expect((await maskEntities('some text', broken, new Telemetry(), false)).complete).toBe(false);
  });
});
