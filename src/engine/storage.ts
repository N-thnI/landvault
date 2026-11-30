import { openDB } from 'idb';

/** IndexedDB on this device. Never synced. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export function memoryStore(): Store {
  const data = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
  };
}

export function deviceStore(): Store {
  if (!('indexedDB' in globalThis)) return memoryStore();
  const db = openDB('landvault', 1, {
    upgrade(d) {
      d.createObjectStore('kv');
    },
  });
  db.catch(() => undefined);
  return {
    get: async <T>(key: string) => (await (await db).get('kv', key)) as T | undefined,
    set: async (key, value) => {
      await (await db).put('kv', value, key);
    },
  };
}
