import type { DetectionSource, Entity, EntityType, LeakScanResult, MaskedText, VaultState } from './contract';
import { detect, isGenericPhrase, NAME_STOPWORDS, stripTitles, wordsOf } from './rules';

export interface NewEntity {
  type: EntityType;
  value: string;
  source: DetectionSource;
  claimant?: boolean;
  prefix?: 'COMMUNITY';
}

export interface Stored {
  id: string;
  type: EntityType;
  value: string;
  aliases: string[];
  token: string;
  source: DetectionSource;
  allowed: boolean;
}

export interface VaultSnapshot {
  entities: Stored[];
  counters: [string, number][];
}

interface Span {
  start: number;
  end: number;
  token: string | null; // null = deliberately left readable
}

const TOKEN = /\[[A-Z]+(?:_[A-Z]+)*_\d+\]/g;
const DIGIT_TYPES: ReadonlySet<EntityType> = new Set(['PHONE', 'ACCOUNT', 'BVN_NIN']);
/** Entities also recognised by part of their name. */
const isNamed = (e: Pick<Stored, 'type' | 'token'>) => e.type === 'PERSON' || e.type === 'COMPANY' || e.token.startsWith('[COMMUNITY_');
const collapse = (s: string) => s.trim().replace(/\s+/g, ' ');

function digitKey(s: string): string {
  return s.replace(/\D/g, '').replace(/^2340?(?=\d{10}$)/, '0');
}

function keyOf(type: EntityType, value: string): string {
  return DIGIT_TYPES.has(type) ? digitKey(value) : collapse(value).toLowerCase();
}

export function nameParts(value: string): string[] {
  return [
    ...new Set(
      wordsOf(value)
        .map((w) => w.toLowerCase())
        // Hyphenated and apostrophised names are kept whole and by piece.
        .flatMap((w) => [w, ...w.split(/['’-]/)])
        .filter((w) => w.length >= 3 && !NAME_STOPWORDS.has(w) && !isGenericPhrase(w) && !/^\d+$/.test(w)),
    ),
  ];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Case-insensitive, whitespace-tolerant, whole words only. */
function pattern(value: string, boundaries = true): RegExp {
  const body = collapse(value).split(' ').map(escapeRe).join('\\s+');
  const before = boundaries && /^[\p{L}\p{N}]/u.test(value) ? '(?<![\\p{L}\\p{N}])' : '';
  const after = boundaries && /[\p{L}\p{N}]$/u.test(value) ? '(?![\\p{L}\\p{N}])' : '';
  return new RegExp(before + body + after, 'giu');
}

export class PrivacyVault {
  #text = '';
  #entities: Stored[] = [];
  #counters = new Map<string, number>();
  #masked = '' as MaskedText;
  /** Entities seen in the current document. Others keep their tokens but claim nothing here. */
  readonly #active = new Set<string>();
  #occurrences = new Map<string, number>();

  /**
   * Start a new document. Entities are kept until reset(), so a token is never
   * reused and a queued report can't be restored with someone else's name.
   * Unmask choices belong to one document and do not carry over.
   */
  setText(text: string): void {
    for (const e of this.#entities) e.allowed = false;
    this.#active.clear();
    this.#text = text;
    // The same full name or number keeps its token. A shared first name proves nothing.
    for (const e of this.#entities) {
      if ([e.value, ...e.aliases].some((v) => v.length >= e.value.length && this.#find(text, v, { ...e, source: 'RULES' }).length > 0)) this.#active.add(e.id);
    }
    this.#render();
  }

  clear(): void {
    this.#entities = [];
    this.#counters.clear();
    this.setText('');
  }

  /** For IndexedDB only. Holds the token map, not the document. */
  snapshot(): VaultSnapshot {
    return { entities: structuredClone(this.#entities), counters: [...this.#counters] };
  }

  restore(snapshot: VaultSnapshot): void {
    this.#entities = structuredClone(snapshot.entities);
    this.#counters = new Map(snapshot.counters);
    for (const e of this.#entities) this.#active.add(e.id);
    this.#render();
  }

  /** Mask whatever the rules recognise in a fragment, read on its own. */
  absorb(text: string): void {
    const hits = detect(this.#withoutAllowed(text).replace(TOKEN, '\u2022'));
    if (hits.length) this.add(hits.map((h) => ({ type: h.type, value: h.value, source: 'RULES' as const })));
  }

  allowedIds(): string[] {
    return this.#entities.filter((e) => e.allowed).map((e) => e.id);
  }

  /** Add entities, longest first, so short mentions join the full name's token. */
  add(items: NewEntity[]): void {
    const ordered = [...items].sort((a, b) => b.value.length - a.value.length);
    // Claimant labels win over a plain mention of the same name.
    for (const item of ordered.sort((a, b) => Number(Boolean(b.claimant)) - Number(Boolean(a.claimant)))) this.#addOne(item);
    this.#render();
  }

  /**
   * The token for one form row. Two rows with the same name get different tokens,
   * so their totals stay apart. Locking the same form again gives the same tokens.
   */
  claimant(name: string, used: ReadonlySet<string>): string {
    const value = collapse(stripTitles(name)) || collapse(name);
    const key = value.toLowerCase();
    const known = this.#entities.find((e) => e.type === 'PERSON' && !used.has(e.token) && e.value.toLowerCase() === key);
    if (known) {
      this.#active.add(known.id);
      this.#render();
      return known.token;
    }
    const token = this.#nextToken('CLAIMANT');
    this.#entities.push({ id: token.slice(1, -1), type: 'PERSON', value, aliases: [], token, source: 'RULES', allowed: false });
    this.#active.add(token.slice(1, -1));
    this.#render();
    return token;
  }

  /** Run the rules until nothing they recognise is left in the masked text. */
  addRuleMatches(): void {
    this.#runRules();
    this.#recall();
    this.#runRules();
  }

  /**
   * Names known from an earlier document are masked here too. A full value keeps its token.
   * A lone part ("Ngozi") may be someone else, so it gets a token of its own.
   */
  #recall(): void {
    const found: NewEntity[] = [];
    for (const e of this.#entities) {
      if (this.#active.has(e.id)) continue;
      const text = this.#masked.replace(TOKEN, '\u2022');
      for (const v of [e.value, ...e.aliases]) {
        if (this.#find(text, v, { ...e, source: 'RULES' }).length) found.push({ type: e.type, value: e.value, source: 'RULES' });
      }
      for (const part of this.#allParts(e)) {
        const hit = [...text.matchAll(pattern(part))][0];
        if (hit) found.push({ type: e.type, value: hit[0], source: 'RULES' });
      }
    }
    if (found.length) this.add(found);
  }

  #runRules(): void {
    for (let pass = 0; pass < 4; pass++) {
      const source = pass === 0 ? this.#text : this.#withoutAllowed(this.#masked).replace(TOKEN, '\u2022');
      const hits = detect(source).filter((h) => h.value.trim());
      const before = this.#masked;
      if (hits.length === 0) return;
      this.add(hits.map((h) => ({ type: h.type, value: h.value, source: 'RULES' as const, ...(h.claimant ? { claimant: true } : {}) })));
      if (pass > 0 && before === this.#masked) return;
    }
  }

  maskSelection(value: string, type: EntityType): VaultState {
    const known = this.#byToken(value.trim());
    if (known) known.allowed = false;
    else {
      const pieces = value.split(TOKEN).map(collapse).filter((p) => /[\p{L}\p{N}]/u.test(p));
      for (const piece of pieces) {
        const target = this.#addOne({ type, value: piece, source: 'USER' });
        if (target) target.allowed = false;
      }
    }
    this.#render();
    return this.state();
  }

  setAllowed(id: string, allowed: boolean): VaultState {
    const e = this.#entities.find((x) => x.id === id);
    if (e) e.allowed = allowed;
    this.#render();
    return this.state();
  }

  get maskedText(): MaskedText {
    return this.#masked;
  }

  state(): VaultState {
    const entities: Entity[] = this.#entities.map((e) => ({
      id: e.id,
      type: e.type,
      value: e.value,
      token: e.token,
      source: e.source,
      occurrences: this.#occurrences.get(e.token) ?? 0,
      allowed: e.allowed,
    }));
    // Entities from earlier documents stay in the map but are not shown.
    return { maskedText: this.#masked, entities: entities.filter((e) => e.occurrences > 0) };
  }

  tokenFor(value: string): string | undefined {
    const key = collapse(stripTitles(value)).toLowerCase();
    return this.#entities.find((e) => [e.value, ...e.aliases].some((v) => collapse(v).toLowerCase() === key))?.token;
  }

  /** Mask any other local string with the same token map. */
  mask(text: string): MaskedText {
    let out = '';
    let at = 0;
    const part = (t: string) => this.#apply(t, this.#spans(t));
    for (const m of text.matchAll(TOKEN)) {
      out += part(text.slice(at, m.index)) + m[0];
      at = m.index + m[0].length;
    }
    return (out + part(text.slice(at))) as MaskedText;
  }

  rehydrate(text: string): string {
    if (text === this.#masked) return this.#text; // exact round trip, partial names included
    const byToken = new Map(this.#entities.map((e) => [e.token.slice(1, -1), e.value]));
    const prefixes = [...new Set([...byToken.keys()].map((k) => k.replace(/_\d+$/, '')))].sort((a, b) => b.length - a.length);
    if (prefixes.length === 0) return text;
    const alt = prefixes.map((p) => p.replace(/_/g, '[_ ]')).join('|');
    const re = new RegExp(`\\[\\s*(${alt})[_ -](\\d+)\\s*\\]|(?<![\\p{L}\\p{N}_])(${alt})_(\\d+)(?!\\d)`, 'giu');
    return text.replace(re, (whole, p1?: string, n1?: string, p2?: string, n2?: string) => {
      const prefix = (p1 ?? p2 ?? '').toUpperCase().replace(/ /g, '_');
      return byToken.get(`${prefix}_${String(Number(n1 ?? n2)).padStart(2, '0')}`) ?? whole;
    });
  }

  /** Checks every decoded string in the payload, so JSON escapes can't hide a value. */
  leakScan(payloadJson: string, options: { allow?: string[]; vocabulary?: ReadonlySet<string> } = {}): LeakScanResult {
    const own = new Map(this.#entities.map((e) => [e.id, e.allowed]));
    const { allow } = options;
    if (allow) for (const e of this.#entities) e.allowed = allow.includes(e.id);
    try {
      return this.#scan(payloadJson, options.vocabulary);
    } finally {
      for (const e of this.#entities) e.allowed = own.get(e.id) ?? false;
    }
  }

  #scan(payloadJson: string, vocabulary: ReadonlySet<string> = new Set()): LeakScanResult {
    const strings: string[] = [];
    const numbers: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (typeof v === 'number') numbers.push(String(v));
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v)) {
          strings.push(k);
          walk(x);
        }
    };
    try {
      walk(JSON.parse(payloadJson));
    } catch {
      strings.push(payloadJson);
    }

    const leaks = new Map<string, string>();
    for (const raw of strings) {
      if (vocabulary.has(raw)) continue;
      const text = this.#withoutAllowed(raw).replace(TOKEN, '•');
      const digitRuns = (text.match(/\d(?:[\s().-]{0,2}\d){6,}/g) ?? []).map(digitKey);
      for (const e of this.#entities) {
        if (e.allowed) continue;
        for (const v of [e.value, ...e.aliases]) {
          if (this.#find(text, v, e).length) leaks.set(v, `${e.type} value still present`);
        }
        for (const part of this.#partsOf(e)) {
          const hit = [...text.matchAll(pattern(part))][0];
          if (hit && ![...leaks.keys()].some((k) => k.toLowerCase().includes(part))) leaks.set(hit[0], 'Part of a masked name');
        }
        if (DIGIT_TYPES.has(e.type) && digitRuns.includes(digitKey(e.value))) leaks.set(e.value, `${e.type} number still present`);
      }
      for (const hit of detect(text)) {
        if (![...leaks.keys()].some((k) => k.includes(hit.value))) leaks.set(hit.value, `Looks like ${hit.type}`);
      }
    }
    for (const n of numbers) {
      const e = this.#entities.find((x) => !x.allowed && DIGIT_TYPES.has(x.type) && digitKey(x.value) === n);
      if (e) leaks.set(e.value, `${e.type} number still present`);
    }
    return {
      ok: leaks.size === 0,
      leaks: [...leaks].map(([value, reason]) => ({ value, reason })),
      allowedUnmasked: this.#entities
        .filter((e) => e.allowed && strings.some((t) => [e.value, ...e.aliases, ...this.#partsOf(e)].some((v) => this.#find(t, v, e).length > 0)))
        .map((e) => e.value),
    };
  }

  #byToken(token: string): Stored | undefined {
    return this.#entities.find((e) => e.token === token);
  }

  #addOne(item: NewEntity): Stored | undefined {
    let value = collapse(item.value);
    if (item.type === 'PERSON') value = stripTitles(value) || value;
    if (!/[\p{L}\p{N}]/u.test(value)) return undefined;
    if (item.source !== 'USER' && isGenericPhrase(value)) return undefined;

    const key = keyOf(item.type, value);
    const same = this.#entities.find((e) => [e.value, ...e.aliases].some((v) => keyOf(e.type, v) === key));
    if (same) {
      this.#active.add(same.id);
      if (![same.value, ...same.aliases].some((v) => v.toLowerCase() === value.toLowerCase())) same.aliases.push(value);
      return same;
    }
    if (item.type === 'PERSON' || item.type === 'COMPANY') {
      const parts = nameParts(value);
      const owner =
        parts.length > 0
          ? this.#entities.find((e) => {
              if (e.type !== item.type || !this.#active.has(e.id)) return false;
              const known = this.#allParts(e);
              return parts.every((p) => known.includes(p));
            })
          : undefined;
      if (owner) {
        owner.aliases.push(value);
        return owner;
      }
    }
    const prefix = item.prefix ?? (item.claimant && item.type === 'PERSON' ? 'CLAIMANT' : item.type);
    const stored: Stored = { id: '', type: item.type, value, aliases: [], token: this.#nextToken(prefix), source: item.source, allowed: false };
    stored.id = stored.token.slice(1, -1);
    this.#entities.push(stored);
    this.#active.add(stored.id);
    return stored;
  }

  #nextToken(prefix: string): string {
    let n = this.#counters.get(prefix) ?? 0;
    let token: string;
    do {
      n += 1;
      token = `[${prefix}_${String(n).padStart(2, '0')}]`;
    } while (this.#text.includes(token.slice(1, -1))); // the document may already contain one
    this.#counters.set(prefix, n);
    return token;
  }

  #allParts(e: Stored): string[] {
    return isNamed(e) ? nameParts(e.value) : [];
  }

  /** Name parts to act on. An allowed name gives up parts it shares with a masked name. */
  #partsOf(e: Stored): string[] {
    const parts = this.#allParts(e);
    if (!e.allowed) return parts;
    const protectedParts = new Set(this.#entities.filter((x) => !x.allowed && this.#active.has(x.id)).flatMap((x) => this.#allParts(x)));
    return parts.filter((p) => !protectedParts.has(p));
  }

  #find(text: string, value: string, e: Pick<Stored, 'source' | 'type' | 'token'>): { start: number; end: number }[] {
    const run = (re: RegExp) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
    const hits = run(pattern(value));
    // A person may highlight part of a word, and a reference may touch other
    // characters. Plain words keep strict boundaries ("Aba" is not "Abandoned").
    const loose = e.source === 'USER' || (!isNamed(e) && /\d/.test(value));
    return hits.length === 0 && loose ? run(pattern(value, false)) : hits;
  }

  #spans(text: string): Span[] {
    const candidates: Span[] = [];
    for (const e of this.#entities) {
      if (!this.#active.has(e.id)) continue;
      const token = e.allowed ? null : e.token;
      for (const v of [e.value, ...e.aliases]) {
        // A one-word alias that another masked name still uses is not freed by unmasking.
        if (e.allowed && isNamed(e) && nameParts(v).length > 0 && v !== e.value && !nameParts(v).every((p) => this.#partsOf(e).includes(p))) continue;
        for (const hit of this.#find(text, v, e)) candidates.push({ ...hit, token });
      }
      for (const p of this.#partsOf(e)) for (const hit of this.#find(text, p, { source: 'RULES', type: e.type, token: e.token })) candidates.push({ ...hit, token });
    }
    // Longest first. Array order (registration order) breaks ties.
    candidates.sort((a, b) => b.end - b.start - (a.end - a.start));
    const taken: Span[] = [];
    for (const c of candidates) {
      let pieces: Span[] = [c];
      for (const t of taken) {
        pieces = pieces.flatMap((p) => {
          if (t.end <= p.start || t.start >= p.end) return [p];
          const out: Span[] = [];
          if (p.start < t.start) out.push({ ...p, end: t.start });
          if (p.end > t.end) out.push({ ...p, start: t.end });
          return out;
        });
      }
      for (const p of pieces) if (/[\p{L}\p{N}]/u.test(text.slice(p.start, p.end))) taken.push(p);
    }
    return taken.sort((a, b) => a.start - b.start);
  }

  #apply(text: string, spans: Span[]): MaskedText {
    // "Harbour Crest" is two parts of one name, so it becomes one token.
    const merged: Span[] = [];
    for (const s of spans) {
      const last = merged.at(-1);
      if (last && s.token && last.token === s.token && /^[ \t]*$/.test(text.slice(last.end, s.start))) merged[merged.length - 1] = { ...last, end: s.end };
      else merged.push(s);
    }
    let out = '';
    let at = 0;
    for (const s of merged) {
      out += text.slice(at, s.start) + (s.token ?? text.slice(s.start, s.end));
      at = s.end;
    }
    return (out + text.slice(at)) as MaskedText;
  }

  #withoutAllowed(text: string): string {
    let out = text;
    for (const e of this.#entities) {
      if (!e.allowed) continue;
      const aliases = e.aliases.filter((a) => !isNamed(e) || nameParts(a).every((p) => this.#partsOf(e).includes(p)));
      for (const v of [e.value, ...aliases, ...this.#partsOf(e)]) out = out.replace(pattern(v), '•');
    }
    return out;
  }

  #render(): void {
    const spans = this.#spans(this.#text);
    this.#masked = this.#apply(this.#text, spans);
    this.#occurrences = new Map();
    for (const s of spans) if (s.token) this.#occurrences.set(s.token, (this.#occurrences.get(s.token) ?? 0) + 1);
    for (const e of this.#entities) {
      if (e.allowed) this.#occurrences.set(e.token, this.#find(this.#text, e.value, e).length);
    }
  }
}
