"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProcessingFields } from "./upload-form";

// Imports a direct link to a video you have the rights to use. The server
// enforces the rules (https only, public host, no platform links).
export function ImportForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    const payload = Object.fromEntries(data.entries());
    setBusy(true);
    try {
      const res = await fetch("/api/jobs/import-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: payload.url,
          name: payload.name,
          confirmed: payload.confirmed === "on",
          min_seconds: payload.min_seconds,
          max_seconds: payload.max_seconds,
          max_clips: payload.max_clips,
          template: payload.template,
          highlight: payload.highlight === "on",
        }),
      });
      const body = (await res.json()) as { projectId?: string; error?: string };
      if (res.status === 202 && body.projectId) {
        router.push(`/dashboard/projects/${body.projectId}`);
        return;
      }
      setError(body.error ?? `Import failed (${res.status}).`);
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="glass space-y-6 rounded-2xl p-6 md:p-8">
      <label className="block">
        <span className="mb-1.5 block text-sm text-slate-300">Project name</span>
        <input name="name" maxLength={80} placeholder="Episode 12 highlights" className="field" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm text-slate-300">Direct video link (https)</span>
        <input name="url" type="url" required inputMode="url" placeholder="https://example.com/video.mp4" className="field" />
        <span className="mt-2 block text-xs text-slate-500">
          Must link straight to a video file. Links from YouTube, TikTok, Instagram and similar platforms are not supported.
        </span>
      </label>

      <ProcessingFields />

      <label className="flex items-start gap-2 text-sm text-slate-300">
        <input name="confirmed" type="checkbox" required className="mt-1 h-5 w-5" />
        <span>I own this video or have permission to use it.</span>
      </label>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}

      <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-60">
        {busy ? "Importing…" : "Import and generate clips"}
      </button>
    </form>
  );
}
