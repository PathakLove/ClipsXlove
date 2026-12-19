import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildAuthUrl, YoutubeError } from "@/lib/youtube/oauth";
import { isSupabaseConfigured } from "@/lib/env";

const STATE_COOKIE = "yt_oauth_state";

// Starts the Google consent flow for a signed-in user. The random state value
// is kept in an httpOnly cookie and checked on the callback (CSRF protection).
export async function GET(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.redirect(new URL("/dashboard/settings?youtube=config", request.url));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const state = randomBytes(24).toString("base64url");
  try {
    const response = NextResponse.redirect(buildAuthUrl(state));
    response.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/youtube",
      maxAge: 600,
    });
    return response;
  } catch (err) {
    const reason = err instanceof YoutubeError ? "config" : "error";
    return NextResponse.redirect(new URL(`/dashboard/settings?youtube=${reason}`, request.url));
  }
}
