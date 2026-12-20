import { afterEach, describe, expect, it, vi } from "vitest";
import { YoutubeError } from "./oauth";
import { sendClipBody, startResumableUpload } from "./upload";

const meta = { title: "Clip", description: "", privacy: "private" as const };

function mockFetch(...responses: Response[]) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => responses.shift() ?? new Response("unexpected", { status: 500 }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("startResumableUpload", () => {
  it("returns the session URL from the Location header", async () => {
    const fn = mockFetch(new Response("", { status: 200, headers: { location: "https://upload.example/session" } }));
    const url = await startResumableUpload("token", meta, 1234);
    expect(url).toBe("https://upload.example/session");
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-Upload-Content-Length"]).toBe("1234");
  });

  it("maps a quota error to a quota YoutubeError", async () => {
    mockFetch(new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 }));
    await expect(startResumableUpload("token", meta, 1)).rejects.toMatchObject({ code: "quota" });
  });

  it("maps 401 to a reconnect error", async () => {
    mockFetch(new Response("{}", { status: 401 }));
    await expect(startResumableUpload("token", meta, 1)).rejects.toMatchObject({ code: "reconnect" });
  });
});

describe("sendClipBody", () => {
  it("returns the video id from the completed upload", async () => {
    mockFetch(new Response(JSON.stringify({ id: "abc123" }), { status: 200 }));
    const body = new Response("data").body!;
    await expect(sendClipBody("https://upload.example/s", "token", body, 4)).resolves.toBe("abc123");
  });

  it("fails when YouTube returns no id", async () => {
    mockFetch(new Response("{}", { status: 200 }));
    const body = new Response("data").body!;
    await expect(sendClipBody("https://upload.example/s", "token", body, 4)).rejects.toBeInstanceOf(YoutubeError);
  });
});
