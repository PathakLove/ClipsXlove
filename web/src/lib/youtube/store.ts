import { createClient } from "@/lib/supabase/server";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { YoutubeError, refreshAccessToken } from "./oauth";

// Saves the refresh token encrypted. Access tokens are never stored: they are
// minted on demand from the refresh token and kept only for one request.
export async function saveConnection(ownerId: string, refreshToken: string, scope: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("youtube_connections").upsert(
    {
      owner_id: ownerId,
      encrypted_refresh_token: encryptSecret(refreshToken),
      scope,
      connected_at: new Date().toISOString(),
    },
    { onConflict: "owner_id" },
  );
  if (error) throw new Error("Could not save the YouTube connection.");
}

export async function getFreshAccessToken(): Promise<{ accessToken: string; ownerId: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new YoutubeError("not_connected", "Sign in required.");

  const { data: row } = await supabase
    .from("youtube_connections")
    .select("encrypted_refresh_token")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!row) throw new YoutubeError("not_connected", "Connect your YouTube channel in Settings first.");

  const refreshToken = decryptSecret(row.encrypted_refresh_token);
  return { accessToken: await refreshAccessToken(refreshToken), ownerId: user.id };
}
