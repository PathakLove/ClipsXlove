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
