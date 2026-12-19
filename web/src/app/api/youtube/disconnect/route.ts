import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

// Removes the stored refresh token. Revoking it at Google is a separate step
// the user can do at myaccount.google.com/permissions.
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.redirect(new URL("/dashboard/settings?youtube=config", request.url), 303);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    await supabase.from("youtube_connections").delete().eq("owner_id", user.id);
  }
  return NextResponse.redirect(new URL("/dashboard/settings?youtube=disconnected", request.url), 303);
}
