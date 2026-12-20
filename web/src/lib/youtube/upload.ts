import { YoutubeError } from "./oauth";

const UPLOAD_INIT_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";

export type UploadMeta = { title: string; description: string; privacy: "private" | "unlisted" | "public" };

// Starts a resumable upload and returns the session URL.
export async function startResumableUpload(accessToken: string, meta: UploadMeta, sizeBytes: number): Promise<string> {
  const res = await fetch(UPLOAD_INIT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(sizeBytes),
      "X-Upload-Content-Type": "video/mp4",
    },
    body: JSON.stringify({
      snippet: { title: meta.title, description: meta.description, categoryId: "22" },
      status: { privacyStatus: meta.privacy, selfDeclaredMadeForKids: false },
    }),
    cache: "no-store",
  });
  throwForApiError(res, await res.clone().text());
  const location = res.headers.get("location");
  if (!location) throw new YoutubeError("upload", "YouTube did not return an upload session.");
  return location;
}

// Streams the clip body into the session. Returns the new video id.
export async function sendClipBody(sessionUrl: string, accessToken: string, body: ReadableStream<Uint8Array>, sizeBytes: number): Promise<string> {
  const res = await fetch(sessionUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "video/mp4",
      "Content-Length": String(sizeBytes),
    },
    body,
    // Required by Node's fetch when the body is a stream.
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  const text = await res.clone().text();
  throwForApiError(res, text);
  const data = JSON.parse(text) as { id?: string };
  if (!data.id) throw new YoutubeError("upload", "YouTube accepted the file but returned no video id.");
  return data.id;
}

// Maps YouTube's error responses to messages the user can act on.
function throwForApiError(res: Response, body: string): void {
  if (res.ok || res.status === 308) return;
  if (res.status === 401) {
    throw new YoutubeError("reconnect", "YouTube access expired. Reconnect your channel in Settings.");
  }
  if (res.status === 403 && /quotaExceeded|uploadLimitExceeded|dailyLimitExceeded/i.test(body)) {
    throw new YoutubeError("quota", "The YouTube daily upload quota is used up. Try again after it resets.");
  }
  if (res.status === 403) {
    throw new YoutubeError("upload", "YouTube refused the upload. Check that the channel can upload videos.");
  }
  throw new YoutubeError("upload", `YouTube upload failed (${res.status}).`);
}

const THUMBNAIL_URL = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";

// Sets a custom thumbnail. YouTube requires the channel to be verified for this,
// so callers should treat a failure as non-fatal and keep the uploaded video.
export async function setThumbnail(accessToken: string, videoId: string, body: ReadableStream<Uint8Array>, sizeBytes: number): Promise<void> {
  const res = await fetch(`${THUMBNAIL_URL}?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "image/jpeg",
      "Content-Length": String(sizeBytes),
    },
    body,
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  if (res.ok) return;
  if (res.status === 403) {
    throw new YoutubeError("upload", "YouTube did not accept the custom thumbnail. Custom thumbnails need a verified channel.");
  }
  throw new YoutubeError("upload", `Thumbnail upload failed (${res.status}).`);
}
