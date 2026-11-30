import type { TelemetryEvent } from './contract';

export const byteLength = (s: string): number => new TextEncoder().encode(s).length;

export class Emitter<T> {
  readonly #listeners = new Set<(value: T) => void>();

  subscribe(cb: (value: T) => void): () => void {
    this.#listeners.add(cb);
    return () => {
      this.#listeners.delete(cb);
    };
  }

  emit(value: T): void {
    for (const cb of [...this.#listeners]) {
      try {
        cb(value);
      } catch {
        // One broken listener must not stop the engine.
      }
    }
  }
}

export class Telemetry extends Emitter<TelemetryEvent> {
  record(e: Omit<TelemetryEvent, 'id' | 'at'>): void {
    this.emit({ ...e, id: crypto.randomUUID(), at: Date.now() });
  }
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out.')), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
