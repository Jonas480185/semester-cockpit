import { z } from "zod";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const body = z
  .string()
  .min(1)
  .max(1048576)
  .refine(
    (s) => s.trim().length > 0,
    "Leere Platzhalter sind keine Fachdateien",
  )
  .refine(
    (s) => Buffer.byteLength(s, "utf8") <= 1048576,
    "Markdown maximal 1 MiB",
  );
const documentPatchBase = z
  .object({
    id,
    expectedVersion: z.number().int().nonnegative(),
    content: body.optional(),
    sections: z.record(z.string().min(1).max(120), body).optional(),
    feedbackIds: z.array(id).max(100).default([]),
    reason: z.string().trim().min(1).max(300),
    fileName: z
      .string()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_. -]*\.md$/)
      .max(150)
      .optional(),
    moduleId: id.nullable().optional(),
    kind: z.enum(["subject", "workflow", "method"]).optional(),
    source: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
const oneBody = (p: { content?: string; sections?: Record<string, string> }) =>
  !!p.content !== !!p.sections;
export const documentPatchInput = documentPatchBase.refine(
  oneBody,
  "Entweder vollständiger Inhalt oder gezielte Abschnitte erforderlich.",
);
export const documentWriteInput = documentPatchBase
  .extend({
    revision: z.number().int().nonnegative(),
    idempotencyKey: z.string().min(8).max(100),
  })
  .refine(
    oneBody,
    "Entweder vollständiger Inhalt oder gezielte Abschnitte erforderlich.",
  );
export const documentReadInput = z
  .object({
    id,
    section: z.string().min(1).max(120).optional(),
    version: z.number().int().positive().optional(),
  })
  .strict();
export type DocumentPatch = z.infer<typeof documentPatchInput>;
