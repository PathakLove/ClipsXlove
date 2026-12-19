"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { validateCredentials } from "@/lib/validation";

function back(mode: "signin" | "signup", error: string): never {
  redirect(`/login?mode=${mode}&error=${encodeURIComponent(error)}`);
}

function readCredentials(formData: FormData): { email: string; password: string } {
  return {
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function signIn(formData: FormData) {
  if (!isSupabaseConfigured()) back("signin", "config");
  const { email, password } = readCredentials(formData);
  const check = validateCredentials(email, password);
  if (!check.ok) back("signin", check.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back("signin", "Email or password is incorrect.");

  redirect("/dashboard");
}

export async function signUp(formData: FormData) {
  if (!isSupabaseConfigured()) back("signup", "config");
  const { email, password } = readCredentials(formData);
  const check = validateCredentials(email, password);
  if (!check.ok) back("signup", check.error);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) back("signup", error.message);

  // With email confirmation enabled, Supabase returns no session yet.
  if (!data.session) {
    redirect("/login?mode=signin&notice=check-email");
  }
  redirect("/dashboard");
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

// Google sign-in through Supabase. Enabled only when the provider is set up in Supabase.
export async function signInWithGoogle() {
  if (!isSupabaseConfigured()) back("signin", "config");
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) back("signin", "oauth");
  redirect(data.url);
}
