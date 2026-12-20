import { describe, expect, it } from "vitest";
import { checkImportUrl, isBlockedPlatform, isPrivateAddress } from "./import-url";

describe("isPrivateAddress", () => {
  it("flags loopback, private, link-local and metadata ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("allows ordinary public addresses", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("handles IPv6 loopback, unique-local, link-local and mapped IPv4", () => {
    expect(isPrivateAddress("::1")).toBe(true);
    expect(isPrivateAddress("fc00::1")).toBe(true);
    expect(isPrivateAddress("fe80::1")).toBe(true);
    expect(isPrivateAddress("::ffff:10.0.0.5")).toBe(true);
    expect(isPrivateAddress("2606:4700:4700::1111")).toBe(false);
  });
});

describe("isBlockedPlatform", () => {
  it("blocks platforms and their subdomains", () => {
    expect(isBlockedPlatform("youtube.com")).toBe(true);
    expect(isBlockedPlatform("www.youtube.com")).toBe(true);
    expect(isBlockedPlatform("youtu.be")).toBe(true);
    expect(isBlockedPlatform("notyoutube.com")).toBe(false);
    expect(isBlockedPlatform("example.com")).toBe(false);
  });
});

describe("checkImportUrl", () => {
  it("accepts a public https link to a video file", () => {
    const res = checkImportUrl("https://cdn.example.com/files/talk.mp4");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.filename).toBe("talk.mp4");
  });

  it("refuses http, credentials, odd ports and internal hosts", () => {
    expect(checkImportUrl("http://example.com/a.mp4").ok).toBe(false);
    expect(checkImportUrl("https://user:pass@example.com/a.mp4").ok).toBe(false);
    expect(checkImportUrl("https://example.com:8443/a.mp4").ok).toBe(false);
    expect(checkImportUrl("https://localhost/a.mp4").ok).toBe(false);
    expect(checkImportUrl("https://169.254.169.254/latest/meta-data.mp4").ok).toBe(false);
  });

  it("refuses platform links with a clear reason", () => {
    const res = checkImportUrl("https://www.youtube.com/watch?v=abc");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/video platforms/);
  });

  it("requires a direct video file extension", () => {
    expect(checkImportUrl("https://example.com/page.html").ok).toBe(false);
    expect(checkImportUrl("https://example.com/").ok).toBe(false);
  });
});
