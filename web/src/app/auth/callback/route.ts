import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Completes Google sign-in (Supabase OAuth). Exchanges the one-time code for a session.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.redirect(new URL("/login?error=oauth", request.url));
}
