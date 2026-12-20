"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { YoutubeUpload } from "./youtube-upload";

type Clip = { id: string; file: string; start: number; end: number; title?: string; score?: number; url: string };
type Snapshot = {
  project?: { status: string; error: string | null };
  logs: string[];
  clips: Clip[];
  warning?: string;
  error?: string;
};

const POLL_MS = 3000;

// Polls the status endpoint while a job is queued or running, then stops.
export function ProjectStatus({
  projectId,
  initialStatus,
  youtubeConnected,
}: {
  projectId: string;
  initialStatus: string;
  youtubeConnected: boolean;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
        const data = (await res.json()) as Snapshot;
        if (cancelled) return;
        setSnapshot(data);
        const next = data.project?.status ?? status;
        setStatus(next);
        if (next === "queued" || next === "running") {
          timer = setTimeout(tick, POLL_MS);
        }
      } catch {
        if (!cancelled) timer = setTimeout(tick, POLL_MS * 2);
      }
    }
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // Only run once per project; status updates come from the poll itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const error = snapshot?.project?.error ?? snapshot?.error;

  return (
    <div className="space-y-6">
      <div className="glass flex items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <p className="text-sm text-slate-400">Status</p>
          <p className="mt-1 font-medium">
            {status === "queued" && "Waiting for the processing server…"}
            {status === "running" && "Transcribing and picking clips…"}
            {status === "done" && "Finished"}
            {status === "failed" && "Something went wrong"}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>

      {snapshot?.warning && (
        <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          {snapshot.warning}
        </p>
      )}
      {status === "failed" && error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {snapshot && snapshot.logs.length > 0 && (
        <details className="glass rounded-2xl p-5" open={status !== "done"}>
          <summary className="cursor-pointer text-sm text-slate-300">Processing log</summary>
          <ol className="mt-3 space-y-1 font-mono text-xs text-slate-400">
            {snapshot.logs.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </details>
      )}

      {snapshot && snapshot.clips.length > 0 && (
        <section aria-label="Generated clips">
          <h2 className="text-lg font-medium">Clips</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {snapshot.clips.map((clip) => (
              <li key={clip.file} className="glass rounded-2xl p-4">
                <p className="font-medium">{clip.title ?? clip.file}</p>
                <p className="mt-1 text-xs text-slate-400 tabular-nums">
                  {formatTime(clip.start)} – {formatTime(clip.end)}
                  {typeof clip.score === "number" ? ` · score ${clip.score}` : ""}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href={clip.url} download={clip.file} className="btn-secondary text-sm">
                    Download MP4
                  </a>
                  <Link href={`/dashboard/projects/${projectId}/clips/${clip.id}`} className="btn-secondary text-sm">
                    Edit clip
                  </Link>
                </div>
                <YoutubeUpload clipId={clip.id} defaultTitle={clip.title ?? clip.file} connected={youtubeConnected} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
