"use client";

import Link from "next/link";
import { useState } from "react";
import { YT_DESCRIPTION_MAX, YT_TITLE_MAX } from "@/lib/validation";

type Props = { clipId: string; defaultTitle: string; connected: boolean; thumbnailFile?: string | null };

// Uploads one clip to YouTube. Nothing is sent until the confirmation box is
// ticked, and the server checks the same rule again.
export function YoutubeUpload({ clipId, defaultTitle, connected, thumbnailFile = null }: Props) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [privacy, setPrivacy] = useState<"private" | "unlisted" | "public">("private");
  const [confirmed, setConfirmed] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; message?: string; url?: string; warning?: string | null }>({ kind: "idle" });

  if (!connected) {
    return (
      <Link href="/dashboard/settings" className="btn-secondary mt-2 inline-flex text-sm">
        Connect YouTube to upload
      </Link>
    );
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/youtube/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clipId, title, description, privacy, confirmed, thumbnailFile }),
      });
      const data = (await res.json()) as { error?: string; url?: string; warning?: string | null };
      if (!res.ok || !data.url) {
        setState({ kind: "error", message: data.error ?? `Upload failed (${res.status}).` });
        return;
      }
      setState({ kind: "done", url: data.url, warning: data.warning ?? null });
    } catch {
      setState({ kind: "error", message: "Network error. Check your connection and try again." });
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary mt-2 text-sm">
        Upload to YouTube
      </button>
    );
  }

  return (
    <form onSubmit={upload} className="mt-3 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <label className="block text-sm">
        <span className="mb-1 block text-slate-300">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={YT_TITLE_MAX} required className="field" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-300">Description</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={YT_DESCRIPTION_MAX}
          className="field"
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-300">Privacy</span>
        <select value={privacy} onChange={(e) => setPrivacy(e.target.value as typeof privacy)} className="field">
          <option value="private">Private</option>
          <option value="unlisted">Unlisted</option>
          <option value="public">Public</option>
        </select>
      </label>
      <label className="flex items-start gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
        <span>I confirm I want to upload this clip to my YouTube channel with these settings.</span>
      </label>

      {state.kind === "error" && <p role="alert" className="text-sm text-red-300">{state.message}</p>}
      {state.kind === "done" && (
        <div className="space-y-1">
          <p role="status" className="text-sm text-emerald-300">
            Uploaded. <a href={state.url} target="_blank" rel="noopener noreferrer" className="underline">Open on YouTube</a>
          </p>
          {state.warning && <p className="text-sm text-amber-200">{state.warning}</p>}
        </div>
      )}

      <div className="flex gap-2">
        <button type="submit" disabled={!confirmed || state.kind === "busy"} className="btn-primary text-sm disabled:cursor-not-allowed disabled:opacity-50">
          {state.kind === "busy" ? "Uploading…" : "Upload now"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
