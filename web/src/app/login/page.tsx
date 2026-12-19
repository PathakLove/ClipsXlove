import Link from "next/link";
import { signIn, signInWithGoogle, signUp } from "./actions";

const ERROR_TEXT: Record<string, string> = {
  config: "Authentication is not configured yet. Add your Supabase keys to .env.local.",
  oauth: "Google sign-in is not available right now. Use email instead.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const mode = params.mode === "signup" ? "signup" : "signin";
  const error = params.error ? (ERROR_TEXT[params.error] ?? params.error) : null;
  const notice =
    params.notice === "check-email" ? "Check your inbox to confirm your email, then sign in." : null;

  const action = mode === "signup" ? signUp : signIn;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-16">
      <div aria-hidden className="glow-orb left-1/2 top-0 h-80 w-80 -translate-x-1/2 bg-violet-600/30" />
      <div className="relative w-full max-w-md">
        <Link href="/" className="mb-8 block text-center text-xl font-semibold tracking-tight">
          <span className="gradient-text">ClipsXlove AI</span>
        </Link>

        <div className="glass rounded-2xl p-8">
          <div className="mb-6 grid grid-cols-2 rounded-lg bg-white/5 p-1 text-sm">
            <Link
              href="/login?mode=signin"
              className={`rounded-md py-2 text-center transition ${mode === "signin" ? "bg-white/10 font-medium" : "text-slate-400 hover:text-white"}`}
            >
              Sign in
            </Link>
            <Link
              href="/login?mode=signup"
              className={`rounded-md py-2 text-center transition ${mode === "signup" ? "bg-white/10 font-medium" : "text-slate-400 hover:text-white"}`}
            >
              Create account
            </Link>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              {notice}
            </p>
          )}

          {process.env.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED === "true" && (
            <form action={signInWithGoogle} className="mb-6">
              <button type="submit" className="btn-secondary w-full">
                Continue with Google
              </button>
            </form>
          )}

          <form action={action} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm text-slate-300">Email</span>
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                className="field"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm text-slate-300">Password</span>
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                className="field"
              />
            </label>
            <button type="submit" className="btn-primary w-full">
              {mode === "signup" ? "Create account" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
