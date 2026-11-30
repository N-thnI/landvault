import { z } from 'zod';

export const detectedEntities = z.object({
  entities: z.array(z.object({ value: z.string(), type: z.enum(['PERSON', 'COMPANY', 'ADDRESS', 'OTHER']) })),
});

export const clauseSummaries = z.object({
  clauses: z.array(z.object({ id: z.string(), summary: z.string() })),
});

export const cleanedItems = z.object({
  items: z.array(
    z.object({
      line: z.number().int(),
      claimantToken: z.string(),
      name: z.string(),
      count: z.number().positive().optional(),
      areaSqm: z.number().positive().optional(),
      maturity: z.enum(['SEEDLING', 'IMMATURE', 'MATURE']).optional(),
    }),
  ),
});

export const fieldReport = z.object({
  kind: z.literal('FIELD'),
  summary: z.string().min(1),
  claimantFlags: z.array(z.object({ claimantToken: z.string(), flags: z.array(z.string()) })),
  recommendations: z.array(z.string()),
});

export const officeReport = z.object({
  kind: z.literal('OFFICE'),
  documentType: z.string().min(1),
  summary: z.string().min(1),
  clauses: z.array(
    z.object({
      title: z.string(),
      risk: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      issue: z.string(),
      suggestedRedline: z.string().optional(),
    }),
  ),
  missingClauses: z.array(z.string()),
});

export type Parsed<T> = { ok: true; value: T } | { ok: false; problem: string };

/** Problems list field paths only, never values. */
export function parseReply<T>(schema: z.ZodType<T>, text: string): Parsed<T> {
  let json: unknown;
  try {
    json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { ok: false, problem: 'The reply was not valid JSON.' };
  }
  const r = schema.safeParse(json);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, problem: r.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.code}`).join('; ') };
}
