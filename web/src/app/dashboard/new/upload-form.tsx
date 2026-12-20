"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ALLOWED_VIDEO_EXTENSIONS, MAX_UPLOAD_BYTES, validateProjectName, validateVideoFile } from "@/lib/validation";

export function ProcessingFields() {
  return (
    <fieldset className="space-y-4 rounded-xl border border-white/10 p-4">
      <legend className="px-1 text-sm text-slate-300">Clip settings</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Shortest clip (s)</span>
          <input name="min_seconds" type="number" min={5} max={120} defaultValue={15} className="field" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Longest clip (s)</span>
          <input name="max_seconds" type="number" min={5} max={120} defaultValue={60} className="field" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Number of clips</span>
          <input name="max_clips" type="number" min={1} max={10} defaultValue={3} className="field" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-slate-400">Caption style</span>
          <select name="template" defaultValue="classic" className="field">
            <option value="classic">Classic</option>
            <option value="neon">Neon</option>
            <option value="boxed">Boxed</option>
            <option value="minimal">Minimal</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input name="highlight" type="checkbox" defaultChecked className="h-5 w-5" />
        Highlight the word being spoken
      </label>
    </fieldset>
  );
}

export function UploadForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    const name = String(data.get("name") ?? "");

    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a video file to upload.");
      return;
    }
    const fileCheck = validateVideoFile({ name: file.name, size: file.size });
    if (!fileCheck.ok) return setError(fileCheck.error);
    const nameCheck = validateProjectName(name || file.name);
    if (!nameCheck.ok) return setError(nameCheck.error);

    // XMLHttpRequest gives upload progress, which fetch does not.
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/jobs");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onloadstart = () => {
      setBusy(true);
      setProgress(0);
    };
    xhr.onerror = () => {
      setBusy(false);
      setProgress(null);
      setError("Network error during upload. Check your connection and try again.");
    };
    xhr.onload = () => {
      let body: { error?: string; projectId?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON response, handled below.
      }
      if (xhr.status === 202 && body.projectId) {
        router.push(`/dashboard/projects/${body.projectId}`);
        return;
      }
      setBusy(false);
      setProgress(null);
      setError(body.error ?? `Upload failed (${xhr.status}).`);
    };
    xhr.send(data);
  }

  return (
    <form onSubmit={submit} className="glass space-y-6 rounded-2xl p-6 md:p-8">
      <label className="block">
        <span className="mb-1.5 block text-sm text-slate-300">Project name</span>
        <input name="name" maxLength={80} placeholder="Episode 12 highlights" className="field" />
      </label>

      <ProcessingFields />

      <label className="block">
        <span className="mb-1.5 block text-sm text-slate-300">Video file</span>
        <input
          name="file"
          type="file"
          accept={ALLOWED_VIDEO_EXTENSIONS.join(",")}
          required
          className="block w-full cursor-pointer rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-6 text-sm text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-gradient-to-r file:from-violet-600 file:to-blue-600 file:px-4 file:py-2 file:text-white"
        />
        <span className="mt-2 block text-xs text-slate-500">
          {ALLOWED_VIDEO_EXTENSIONS.join(", ")} up to {Math.round(MAX_UPLOAD_BYTES / 1024 / 1024 / 1024)} GB. Only upload videos you own or have permission to use.
        </span>
      </label>

      {progress !== null && (
        <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60">
        {busy ? `Uploading${progress !== null ? ` ${progress}%` : ""}…` : "Upload and generate clips"}
      </button>
    </form>
  );
}
