// Google OAuth 2.0 for YouTube. Requests the narrowest scope that can upload videos.
// Client secret is read on the server only and never reaches the browser.

export const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
export const YOUTUBE_READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function youtubeConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_YOUTUBE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new YoutubeError("config", "YouTube is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_YOUTUBE_REDIRECT_URI.");
  }
  return { clientId, clientSecret, redirectUri };
}

export class YoutubeError extends Error {
  constructor(
    public readonly code: "config" | "reconnect" | "quota" | "upload" | "not_connected",
    message: string,
  ) {
    super(message);
  }
}

export function buildAuthUrl(state: string): string {
  const { clientId, redirectUri } = youtubeConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    // Offline access returns a refresh token; consent forces it on reconnect.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    scope: YOUTUBE_UPLOAD_SCOPE,
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string };

export async function exchangeCode(code: string): Promise<TokenResponse> {
  const { clientId, clientSecret, redirectUri } = youtubeConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new YoutubeError("reconnect", "Google rejected the authorization code. Try connecting again.");
  return (await res.json()) as TokenResponse;
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const { clientId, clientSecret } = youtubeConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (res.status === 400 || res.status === 401) {
    // invalid_grant: the user revoked access or the token expired (6 months unused).
    throw new YoutubeError("reconnect", "YouTube access has expired or was revoked. Reconnect your channel in Settings.");
  }
  if (!res.ok) throw new YoutubeError("upload", `Could not refresh YouTube access (${res.status}).`);
  const body = (await res.json()) as { access_token: string };
  return body.access_token;
}
