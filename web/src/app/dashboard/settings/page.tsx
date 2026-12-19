import { signOut } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";
import { isYoutubeConfigured } from "@/lib/youtube/config";

const NOTICES: Record<string, { tone: "ok" | "bad"; text: string }> = {
  connected: { tone: "ok", text: "YouTube channel connected." },
  disconnected: { tone: "ok", text: "YouTube disconnected. You can revoke access at myaccount.google.com/permissions." },
  denied: { tone: "bad", text: "YouTube connection was cancelled." },
  reconnect: { tone: "bad", text: "Google did not return a refresh token. Try connecting again." },
  state: { tone: "bad", text: "The connection request could not be verified. Try again." },
  config: { tone: "bad", text: "YouTube is not configured on this server yet." },
  error: { tone: "bad", text: "Could not connect YouTube. Try again later." },
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ youtube?: string }> }) {
  const { youtube } = await searchParams;
  const notice = youtube ? NOTICES[youtube] : undefined;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: connection } = await supabase.from("youtube_connections").select("connected_at").maybeSingle();
  const { count: projectCount } = await supabase.from("projects").select("id", { count: "exact", head: true });
  const { count: clipCount } = await supabase.from("clips").select("id", { count: "exact", head: true });
  const { count: uploadCount } = await supabase
    .from("youtube_uploads")
    .select("id", { count: "exact", head: true })
    .eq("status", "done");

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings</h1>
      </header>

      {notice && (
        <p
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${notice.tone === "ok" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200" : "border-red-500/30 bg-red-500/10 text-red-200"}`}
        >
          {notice.text}
        </p>
      )}

      <section aria-labelledby="profile" className="glass rounded-2xl p-6">
        <h2 id="profile" className="text-lg font-medium">Profile</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-slate-400">Email</dt>
          <dd className="break-all">{user?.email}</dd>
          <dt className="text-slate-400">Plan</dt>
          <dd>Free (limits apply, see below)</dd>
        </dl>
      </section>

      <section aria-labelledby="usage" className="glass rounded-2xl p-6">
        <h2 id="usage" className="text-lg font-medium">Usage</h2>
        <dl className="mt-4 grid grid-cols-3 gap-4 text-center">
          <div>
            <dt className="text-xs text-slate-400">Projects</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{projectCount ?? 0}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Clips</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{clipCount ?? 0}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">YouTube uploads</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{uploadCount ?? 0}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-slate-500">
          Source videos and clips are kept on the processing server. They are not kept after a server restart on the free hosting tier.
        </p>
      </section>

      <section aria-labelledby="youtube" className="glass rounded-2xl p-6">
        <h2 id="youtube" className="text-lg font-medium">YouTube</h2>
        {!isYoutubeConfigured() ? (
          <p className="mt-3 text-sm text-slate-400">YouTube is not configured on this server. Add the Google OAuth keys to enable uploads.</p>
        ) : connection ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-emerald-300">
              Connected since {new Date(connection.connected_at).toLocaleDateString("en-IN")}. Uploads need your confirmation each time.
            </p>
            <form action="/api/youtube/disconnect" method="post">
              <button type="submit" className="btn-secondary text-sm">Disconnect</button>
            </form>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-slate-400">
              Connect with Google. ClipsXlove asks only for permission to upload videos to your channel.
            </p>
            <a href="/api/youtube/connect" className="btn-primary text-sm">Connect YouTube</a>
          </div>
        )}
      </section>

      <section aria-labelledby="privacy" className="glass rounded-2xl p-6">
        <h2 id="privacy" className="text-lg font-medium">Privacy and account</h2>
        <p className="mt-3 text-sm text-slate-400">
          Only upload videos you own or have permission to use. Your YouTube refresh token is stored encrypted on the server and is never shown in the browser.
        </p>
        <form action={signOut} className="mt-5">
          <button type="submit" className="btn-secondary text-sm">Sign out</button>
        </form>
      </section>
    </div>
  );
}
