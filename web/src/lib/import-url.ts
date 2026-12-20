import dns from "node:dns";
import net from "node:net";
import { Agent } from "undici";
import { ALLOWED_VIDEO_EXTENSIONS, MAX_UPLOAD_BYTES } from "@/lib/validation";

// Platforms whose terms forbid downloading. Links to these are refused outright,
// and the app never tries to get around that.
export const BLOCKED_PLATFORMS = [
  "youtube.com", "youtu.be", "youtube-nocookie.com", "tiktok.com", "instagram.com",
  "facebook.com", "fb.watch", "fb.com", "twitter.com", "x.com", "t.co", "vimeo.com",
  "dailymotion.com", "twitch.tv", "netflix.com", "primevideo.com", "hotstar.com",
  "disneyplus.com", "spotify.com",
];

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
    const first = parseInt(lower.split(":")[0] || "0", 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00;
  }
  return true; // not an IP we understand: treat as unsafe
}

export function isBlockedPlatform(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return BLOCKED_PLATFORMS.some((p) => host === p || host.endsWith(`.${p}`));
}

export type ImportCheck = { ok: true; url: URL; filename: string } | { ok: false; error: string };

// Format and policy checks, with no network access. Runs before anything is fetched.
export function checkImportUrl(raw: string): ImportCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "That is not a valid URL." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Only https:// links are accepted." };
  if (url.username || url.password) return { ok: false, error: "Links with login details are not accepted." };
  if (url.port && url.port !== "443") return { ok: false, error: "Only the standard https port is accepted." };
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "That host cannot be used for imports." };
  }
  if (net.isIP(host) && isPrivateAddress(host)) return { ok: false, error: "That address is not public." };
  if (isBlockedPlatform(host)) {
    return {
      ok: false,
      error: "Links from video platforms cannot be imported. Download the file yourself, then upload it here.",
    };
  }
  const filename = decodeURIComponent(url.pathname.split("/").pop() ?? "");
  const dot = filename.lastIndexOf(".");
  const ext = dot >= 0 ? filename.slice(dot).toLowerCase() : "";
  if (!(ALLOWED_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    return { ok: false, error: `The link must point directly at a video file (${ALLOWED_VIDEO_EXTENSIONS.join(", ")}).` };
  }
  return { ok: true, url, filename };
}

// DNS lookup that refuses private addresses. Used as the connection's lookup
// function, so the address that was checked is the address that gets connected to.
// This blocks DNS rebinding, where a name resolves to a public IP for the check
// and to an internal one for the connection.
function safeLookup(hostname: string, options: { all?: boolean; family?: number }, callback: (...args: unknown[]) => void) {
  dns.lookup(hostname, { all: true, family: options.family }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new Error("The host resolves to a private address."));
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

export const safeAgent = new Agent({ connect: { lookup: safeLookup as never, timeout: 10_000 } });

export { MAX_UPLOAD_BYTES };
