import { z } from 'zod';
import type { ClauseInfo, MaskedText } from '../contract';
import { readModelStatus, type PreferOnDevice } from '../hybridAi';
import { clauseSummaries, parseReply } from '../schemas';
import { byteLength, withTimeout, type Telemetry } from '../telemetry';

/** Shorten without cutting a token in half. */
function cut(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n).replace(/\[[A-Z_0-9]*$/, '').trimEnd() + '…';
}

/** Deterministic: numbered headings such as "4. RENT" or "Clause 4: Rent". */
export function findClauses(masked: MaskedText): ClauseInfo[] {
  const heads = [...masked.matchAll(/^[ \t]*(?:clause[ \t]+)?(\d{1,2})[.):][ \t]+(\S.*)$/gim)];
  return heads.map((m, i) => {
    const line = m[2].trim();
    const stop = line.search(/[:.](?:\s|$)/);
    const title = cut(stop > 0 && stop <= 70 ? line.slice(0, stop) : line, 70);
    const body = masked.slice(m.index, heads[i + 1]?.index ?? masked.length);
    const key = title.replace(/…$/, '');
    const rest = body.slice(body.indexOf(key) + key.length).replace(/^[\s:.]+/, '').replace(/\s+/g, ' ');
    return { id: `c${i + 1}`, title, summary: cut(rest, 180) };
  });
}

/** PREFER_ON_DEVICE on masked text, with cloud fallback off until the user has confirmed a preview. */
export async function identifyClauses(masked: MaskedText, model: PreferOnDevice, telemetry: Telemetry, offline: boolean, summarise = true): Promise<ClauseInfo[]> {
  const started = performance.now();
  const clauses = findClauses(masked);
  let used: 'ON_DEVICE' | 'RULES' = 'RULES';
  if (summarise && clauses.length > 0 && (await readModelStatus()) === 'ready') {
    const input = cut(JSON.stringify(clauses), 8000);
    const ask = async (note = '') => {
      const prompt =
        `Summarise each clause in one plain sentence. Keep bracketed tokens unchanged. Reply with JSON {"clauses":[{"id":"c1","summary":"..."}]}.${note}\n${input}` as MaskedText;
      const r = await withTimeout(model.generate(prompt, { responseConstraint: z.toJSONSchema(clauseSummaries) }), 60_000);
      return parseReply(clauseSummaries, r.text);
    };
    try {
      let reply = await ask();
      if (!reply.ok) reply = await ask(` Your last reply was invalid (${reply.problem}).`);
      if (reply.ok) {
        used = 'ON_DEVICE';
        for (const s of reply.value.clauses) {
          const c = clauses.find((x) => x.id === s.id);
          if (c && s.summary.trim()) c.summary = s.summary.trim();
        }
      }
    } catch {
      // The deterministic list stands.
    }
  }
  telemetry.record({
    task: 'IDENTIFY_CLAUSES',
    modeRequested: 'PREFER_ON_DEVICE',
    backendUsed: used,
    latencyMs: Math.round(performance.now() - started),
    offline,
    payloadBytes: byteLength(masked),
    ok: true,
  });
  return clauses;
}
