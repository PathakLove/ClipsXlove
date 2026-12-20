import { describe, expect, it } from "vitest";
import { clampTrim, formatSeconds, parseRenderRequest, wordsInWindow } from "./editor";

const base = { start: 10, end: 30, aspect: "9:16", template: "classic", highlight: true, captions: true };

describe("parseRenderRequest", () => {
  it("accepts a valid request", () => {
    const res = parseRenderRequest({ ...base, overrides: { "3": "Hi" } });
    expect(res.ok).toBe(true);
  });

  it("rejects an inverted or overlong range", () => {
    expect(parseRenderRequest({ ...base, start: 20, end: 10 }).ok).toBe(false);
    expect(parseRenderRequest({ ...base, start: 0, end: 500 }).ok).toBe(false);
  });

  it("rejects unknown aspect and template values", () => {
    expect(parseRenderRequest({ ...base, aspect: "4:3" }).ok).toBe(false);
    expect(parseRenderRequest({ ...base, template: "comic" }).ok).toBe(false);
  });

  it("rejects non-numeric override keys and control characters", () => {
    expect(parseRenderRequest({ ...base, overrides: { "abc": "x" } }).ok).toBe(false);
    expect(parseRenderRequest({ ...base, overrides: { "1": "bad\u0007" } }).ok).toBe(false);
  });

  it("limits overlay length", () => {
    expect(parseRenderRequest({ ...base, title: "x".repeat(81) }).ok).toBe(false);
  });
});

describe("clampTrim", () => {
  const original = { start: 10, end: 30 };

  it("keeps the trim inside the original window", () => {
    expect(clampTrim(5, 40, original)).toEqual({ start: 10, end: 30 });
  });

  it("keeps at least one second between start and end", () => {
    const r = clampTrim(29.8, 29.9, original);
    expect(r.end - r.start).toBeGreaterThanOrEqual(1);
    expect(r.end).toBeLessThanOrEqual(30);
  });
});

describe("wordsInWindow", () => {
  it("returns words that overlap the window", () => {
    const words = [
      { index: 0, start: 1, end: 2, text: "a" },
      { index: 1, start: 9.5, end: 10.5, text: "b" },
      { index: 2, start: 29, end: 31, text: "c" },
      { index: 3, start: 40, end: 41, text: "d" },
    ];
    expect(wordsInWindow(words, 10, 30).map((w) => w.text)).toEqual(["b", "c"]);
  });
});

describe("formatSeconds", () => {
  it("formats minutes and seconds", () => {
    expect(formatSeconds(75.2)).toBe("1:15.2");
    expect(formatSeconds(-3)).toBe("0:00.0");
  });
});
