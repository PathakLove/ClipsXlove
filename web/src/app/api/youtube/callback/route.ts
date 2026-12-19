import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exchangeCode, YOUTUBE_UPLOAD_SCOPE, YoutubeError } from "@/lib/youtube/oauth";
import { saveConnection } from "@/lib/youtube/store";
import { isSupabaseConfigured } from "@/lib/env";

const STATE_COOKIE = "yt_oauth_state";

function back(request: Request, result: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/dashboard/settings?youtube=${result}`, request.url));
  res.cookies.set(STATE_COOKIE, "", { path: "/api/youtube", maxAge: 0 });
  return res;
}

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) return back(request, "config");
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = request.headers
    .get("cookie")
    ?.split("; ")
    .find((c) => c.startsWith(`${STATE_COOKIE}=`))
    ?.split("=")[1];

  if (url.searchParams.get("error")) return back(request, "denied");
  if (!code || !state || !expected || state !== expected) return back(request, "state");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  try {
    const tokens = await exchangeCode(code);
    if (!tokens.refresh_token) return back(request, "reconnect");
    await saveConnection(user.id, tokens.refresh_token, tokens.scope ?? YOUTUBE_UPLOAD_SCOPE);
    return back(request, "connected");
  } catch (err) {
    if (err instanceof YoutubeError && err.code === "config") return back(request, "config");
    return back(request, "error");
  }
}
