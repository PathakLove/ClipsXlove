// Validation and helpers for the clip editor. Pure functions, so they are unit tested.

import { z } from "zod";

export const ASPECTS = ["9:16", "1:1", "16:9"] as const;
export const TEMPLATES = ["classic", "neon", "boxed", "minimal"] as const;
export const MAX_RENDER_SECONDS = 120;
export const MAX_OVERLAY_CHARS = 80;
export const MAX_WORD_CHARS = 40;

export const renderSchema = z
  .object({
    start: z.number().finite().min(0),
    end: z.number().finite().positive(),
    aspect: z.enum(ASPECTS),
    template: z.enum(TEMPLATES),
    highlight: z.boolean(),
    captions: z.boolean(),
    title: z.string().max(MAX_OVERLAY_CHARS).optional().nullable(),
    brand: z.string().max(MAX_OVERLAY_CHARS).optional().nullable(),
    // Word index (as a string key) -> replacement text. Empty text removes the word.
    overrides: z
      .record(
        z.string().regex(/^\d{1,6}$/),
        z.string().max(MAX_WORD_CHARS).refine((t) => !/[\u0000-\u001f]/.test(t), "Control characters are not allowed."),
      )
      .default({}),
  })
  .superRefine((v, ctx) => {
    if (v.end <= v.start) ctx.addIssue({ code: "custom", path: ["end"], message: "End must be after start." });
    if (v.end - v.start > MAX_RENDER_SECONDS) {
      ctx.addIssue({ code: "custom", path: ["end"], message: `A clip can be at most ${MAX_RENDER_SECONDS} seconds.` });
    }
  });

export type RenderRequest = z.infer<typeof renderSchema>;

export type ParseResult = { ok: true; value: RenderRequest } | { ok: false; error: string };

export function parseRenderRequest(input: unknown): ParseResult {
  const parsed = renderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid render settings." };
  }
  return { ok: true, value: parsed.data };
}

// The editor may only trim inside the window the clip was originally cut from.
export function trimBounds(original: { start: number; end: number }) {
  return { min: original.start, max: original.end, minLength: 1 };
}

export function clampTrim(start: number, end: number, original: { start: number; end: number }) {
  const { min, max, minLength } = trimBounds(original);
  const s = Math.min(Math.max(start, min), max - minLength);
  const e = Math.min(Math.max(end, s + minLength), max);
  return { start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) };
}

export type TranscriptWord = { index: number; start: number; end: number; text: string };

export function wordsInWindow(words: TranscriptWord[], start: number, end: number): TranscriptWord[] {
  return words.filter((w) => w.end > start && w.start < end);
}

export function formatSeconds(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}
