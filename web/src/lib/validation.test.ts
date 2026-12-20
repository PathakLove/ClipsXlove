import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  validateCredentials,
  validateImportUrl,
  validateProjectName,
  validateVideoFile,
} from "./validation";

describe("validateVideoFile", () => {
  it("accepts supported extensions regardless of case", () => {
    expect(validateVideoFile({ name: "talk.MP4", size: 1000 })).toEqual({ ok: true });
    expect(validateVideoFile({ name: "clip.webm", size: 1 })).toEqual({ ok: true });
  });

  it("rejects unsupported or missing extensions", () => {
    expect(validateVideoFile({ name: "notes.pdf", size: 1000 }).ok).toBe(false);
    expect(validateVideoFile({ name: "noextension", size: 1000 }).ok).toBe(false);
  });

  it("rejects empty files and files over the limit", () => {
    expect(validateVideoFile({ name: "a.mp4", size: 0 }).ok).toBe(false);
    expect(validateVideoFile({ name: "a.mp4", size: MAX_UPLOAD_BYTES + 1 }).ok).toBe(false);
    expect(validateVideoFile({ name: "a.mp4", size: MAX_UPLOAD_BYTES }).ok).toBe(true);
  });
});

describe("validateProjectName", () => {
  it("trims and requires a name", () => {
    expect(validateProjectName("   ").ok).toBe(false);
    expect(validateProjectName("My podcast").ok).toBe(true);
  });

  it("rejects overly long names", () => {
    expect(validateProjectName("x".repeat(81)).ok).toBe(false);
  });
});

describe("validateCredentials", () => {
  it("rejects malformed email and short passwords", () => {
    expect(validateCredentials("nope", "longenough").ok).toBe(false);
    expect(validateCredentials("a@b.co", "short").ok).toBe(false);
    expect(validateCredentials("a@b.co", "longenough").ok).toBe(true);
  });
});

describe("validateImportUrl", () => {
  it("rejects malformed and non-https URLs", () => {
    expect(validateImportUrl("not a url").ok).toBe(false);
    expect(validateImportUrl("ftp://example.com/a.mp4").ok).toBe(false);
  });

  it("reports import as not enabled for valid https links", () => {
    const result = validateImportUrl("https://example.com/a.mp4");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/not enabled/);
  });
});

import { validateYoutubeMeta } from "./validation";

describe("validateYoutubeMeta", () => {
  const base = { title: "My clip", description: "", privacy: "private", confirmed: true };

  it("requires explicit confirmation", () => {
    expect(validateYoutubeMeta({ ...base, confirmed: false }).ok).toBe(false);
  });

  it("validates title, description and privacy", () => {
    expect(validateYoutubeMeta({ ...base, title: "  " }).ok).toBe(false);
    expect(validateYoutubeMeta({ ...base, title: "x".repeat(101) }).ok).toBe(false);
    expect(validateYoutubeMeta({ ...base, description: "x".repeat(5001) }).ok).toBe(false);
    expect(validateYoutubeMeta({ ...base, privacy: "friends" }).ok).toBe(false);
    expect(validateYoutubeMeta(base)).toEqual({ ok: true });
  });
});

import { DEFAULT_PROCESSING, parseProcessingOptions } from "./validation";

describe("parseProcessingOptions", () => {
  it("uses defaults when fields are missing", () => {
    expect(parseProcessingOptions({})).toEqual({ ok: true, value: DEFAULT_PROCESSING });
  });

  it("parses form strings", () => {
    const res = parseProcessingOptions({ min_seconds: "20", max_seconds: "45", max_clips: "5", template: "neon", highlight: "on" });
    expect(res).toEqual({ ok: true, value: { min_seconds: 20, max_seconds: 45, max_clips: 5, template: "neon", highlight: true } });
  });

  it("rejects bad ranges, counts, templates and non-integers", () => {
    expect(parseProcessingOptions({ min_seconds: "50", max_seconds: "20" }).ok).toBe(false);
    expect(parseProcessingOptions({ max_seconds: "500" }).ok).toBe(false);
    expect(parseProcessingOptions({ max_clips: "0" }).ok).toBe(false);
    expect(parseProcessingOptions({ template: "comic" }).ok).toBe(false);
    expect(parseProcessingOptions({ min_seconds: "15.5" }).ok).toBe(false);
  });
});
