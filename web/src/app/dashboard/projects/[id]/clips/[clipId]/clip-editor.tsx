"use client";

import { useEffect, useRef, useState } from "react";
import { clampTrim, formatSeconds, type TranscriptWord } from "@/lib/editor";
import { YoutubeUpload } from "../../youtube-upload";

type Settings = {
  aspect: "9:16" | "1:1" | "16:9";
  template: "classic" | "neon" | "boxed" | "minimal";
  highlight: boolean;
  captions: boolean;
  title: string;
  brand: string;
};

type Saved = Partial<Settings> & { start?: number; end?: number; overrides?: Record<string, string> };

type EditorData = {
  clip: {
    id: string;
    projectId: string;
    title: string;
    original: { start: number; end: number };
    currentFile: string;
    previewUrl: string;
    thumbnailFile: string | null;
    editOptions: Saved;
  };
  words: TranscriptWord[];
};

const DEFAULT_SETTINGS: Settings = {
  aspect: "9:16",
  template: "classic",
  highlight: true,
  captions: true,
  title: "",
  brand: "",
};

const POLL_MS = 1500;
const POLL_LIMIT = 200; // about 5 minutes

export function ClipEditor({
  clipId,
  projectId,
  defaultTitle,
  youtubeConnected,
}: {
  clipId: string;
  projectId: string;
  defaultTitle: string;
  youtubeConnected: boolean;
}) {
  const [data, setData] = useState<EditorData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [render, setRender] = useState<{ kind: "idle" | "busy" | "done" | "error"; message?: string }>({ kind: "idle" });
  const [thumb, setThumb] = useState<{ file: string; url: string } | null>(null);
  const [thumbMessage, setThumbMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/clips/${clipId}/editor`, { cache: "no-store" });
        const body = (await res.json()) as EditorData & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(body.error ?? "Could not load the editor.");
          return;
        }
        const saved = body.clip.editOptions ?? {};
        const original = body.clip.original;
        const trimmed = clampTrim(saved.start ?? original.start, saved.end ?? original.end, original);
        setData(body);
        setStart(trimmed.start);
        setEnd(trimmed.end);
        setSettings({ ...DEFAULT_SETTINGS, ...pickSettings(saved) });
        setOverrides(
          Object.fromEntries(Object.entries(saved.overrides ?? {}).map(([k, v]) => [Number(k), v])),
        );
        setPreviewUrl(body.clip.previewUrl);
        setCurrentFile(body.clip.currentFile);
        if (body.clip.thumbnailFile) {
          setThumb({
            file: body.clip.thumbnailFile,
            url: `/api/projects/${projectId}/files/${encodeURIComponent(body.clip.thumbnailFile)}`,
          });
        }
      } catch {
        if (!cancelled) setLoadError("Network error while loading the editor.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clipId, projectId]);

  if (loadError) {
    return <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{loadError}</p>;
  }
  if (!data) return <p className="text-sm text-slate-400">Loading editor…</p>;

  const original = data.clip.original;
  const length = end - start;

  function setTrim(nextStart: number, nextEnd: number) {
    const r = clampTrim(nextStart, nextEnd, original);
    setStart(r.start);
    setEnd(r.end);
  }

  function nudge(which: "start" | "end", delta: number) {
    if (which === "start") setTrim(start + delta, end);
    else setTrim(start, end + delta);
  }

  function setWord(index: number, text: string, originalText: string) {
    setOverrides((prev) => {
      const next = { ...prev };
      if (text === originalText) delete next[index];
      else next[index] = text;
      return next;
    });
  }

  async function renderPreview() {
    setRender({ kind: "busy" });
    const overridePayload = Object.fromEntries(
      Object.entries(overrides).map(([k, v]) => [String(k), v]),
    );
    try {
      const res = await fetch(`/api/clips/${clipId}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start,
          end,
          aspect: settings.aspect,
          template: settings.template,
          highlight: settings.highlight,
          captions: settings.captions,
          title: settings.title.trim() || null,
          brand: settings.brand.trim() || null,
          overrides: overridePayload,
        }),
      });
      const started = (await res.json()) as { renderId?: string; error?: string };
      if (!res.ok || !started.renderId) {
        setRender({ kind: "error", message: started.error ?? `Render failed to start (${res.status}).` });
        return;
      }
      for (let i = 0; i < POLL_LIMIT && mounted.current; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        const poll = await fetch(`/api/clips/${clipId}/render/${started.renderId}`, { cache: "no-store" });
        const state = (await poll.json()) as { status?: string; error?: string | null; file?: string; previewUrl?: string };
        if (state.status === "done" && state.previewUrl && state.file) {
          setCurrentFile(state.file);
          setPreviewUrl(`${state.previewUrl}?v=${Date.now()}`);
          setRender({ kind: "done", message: "New version ready." });
          return;
        }
        if (state.status === "failed") {
          setRender({ kind: "error", message: state.error ?? "Render failed." });
          return;
        }
      }
      setRender({ kind: "error", message: "The render is taking too long. Check back on the project page." });
    } catch {
      setRender({ kind: "error", message: "Network error during render." });
    }
  }

  async function makeThumbnail() {
    const time = videoRef.current?.currentTime ?? 0;
    setThumbMessage(null);
    const res = await fetch(`/api/clips/${clipId}/thumbnail`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ time }),
    });
    const body = (await res.json()) as { thumbnailFile?: string; previewUrl?: string; error?: string };
    if (!res.ok || !body.thumbnailFile || !body.previewUrl) {
      setThumbMessage(body.error ?? "Could not create the thumbnail.");
      return;
    }
    setThumb({ file: body.thumbnailFile, url: `${body.previewUrl}?v=${Date.now()}` });
  }

  const wordsInTrim = data.words.filter((w) => w.end > start && w.start < end);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-label="Preview" className="space-y-4">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
          {previewUrl ? (
            <video
              ref={videoRef}
              key={previewUrl}
              src={previewUrl}
              controls
              playsInline
              preload="metadata"
              className="mx-auto max-h-[70vh] w-full object-contain"
            />
          ) : (
            <p className="p-8 text-center text-sm text-slate-400">No preview yet.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {currentFile && previewUrl && (
            <a href={previewUrl} download={currentFile} className="btn-secondary text-sm">
              Download this version
            </a>
          )}
          <button type="button" onClick={makeThumbnail} className="btn-secondary text-sm">
            Use this frame as thumbnail
          </button>
        </div>
        {thumb && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumb.url} alt="Selected thumbnail" className="h-16 w-28 rounded-lg object-cover" />
            <p className="text-xs text-slate-400">This frame will be set as the YouTube thumbnail.</p>
          </div>
        )}
        {thumbMessage && <p role="alert" className="text-sm text-red-300">{thumbMessage}</p>}

        <div className="glass space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-medium">Trim</h2>
          <p className="text-xs text-slate-400">
            Length {length.toFixed(1)}s. You can trim inside the original clip ({formatSeconds(original.start)} to {formatSeconds(original.end)}).
          </p>
          <TrimRow label="Start" value={start} min={original.start} max={original.end} onChange={(v) => setTrim(v, end)} onNudge={(d) => nudge("start", d)} />
          <TrimRow label="End" value={end} min={original.start} max={original.end} onChange={(v) => setTrim(start, v)} onNudge={(d) => nudge("end", d)} />
        </div>

        <section aria-labelledby="upload-title" className="glass rounded-2xl p-5">
          <h2 id="upload-title" className="text-base font-medium">Send to YouTube</h2>
          <p className="mt-1 text-xs text-slate-400">Uploads the version currently shown above, with the thumbnail you chose.</p>
          <YoutubeUpload clipId={clipId} defaultTitle={defaultTitle} connected={youtubeConnected} thumbnailFile={thumb?.file ?? null} />
        </section>
      </section>

      <section aria-label="Edit settings" className="space-y-6">
        <div className="glass space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-medium">Frame and captions</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-slate-400">Aspect ratio</span>
              <select value={settings.aspect} onChange={(e) => setSettings({ ...settings, aspect: e.target.value as Settings["aspect"] })} className="field">
                <option value="9:16">9:16 (Shorts, Reels)</option>
                <option value="1:1">1:1 (square)</option>
                <option value="16:9">16:9 (landscape)</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-400">Caption style</span>
              <select value={settings.template} onChange={(e) => setSettings({ ...settings, template: e.target.value as Settings["template"] })} className="field">
                <option value="classic">Classic</option>
                <option value="neon">Neon</option>
                <option value="boxed">Boxed</option>
                <option value="minimal">Minimal</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.captions} onChange={(e) => setSettings({ ...settings, captions: e.target.checked })} className="h-5 w-5" />
              Captions
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.highlight} onChange={(e) => setSettings({ ...settings, highlight: e.target.checked })} className="h-5 w-5" />
              Highlight spoken word
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-400">Title overlay (optional)</span>
            <input value={settings.title} maxLength={80} onChange={(e) => setSettings({ ...settings, title: e.target.value })} className="field" placeholder="Shown at the top" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-400">Brand or handle (optional)</span>
            <input value={settings.brand} maxLength={80} onChange={(e) => setSettings({ ...settings, brand: e.target.value })} className="field" placeholder="@yourchannel" />
          </label>
        </div>

        <div className="glass space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-medium">Transcript</h2>
          <p className="text-xs text-slate-400">Fix any word the speech-to-text got wrong. Clear a word to remove it from the captions.</p>
          {wordsInTrim.length === 0 ? (
            <p className="text-sm text-slate-400">No speech in this range.</p>
          ) : (
            <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {wordsInTrim.map((w) => {
                const value = overrides[w.index] ?? w.text;
                return (
                  <li key={w.index} className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-xs tabular-nums text-slate-500">{formatSeconds(w.start)}</span>
                    <input
                      aria-label={`Word at ${formatSeconds(w.start)}`}
                      value={value}
                      maxLength={40}
                      onChange={(e) => setWord(w.index, e.target.value, w.text)}
                      className="field py-2"
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {Object.keys(overrides).length > 0 && (
            <button type="button" onClick={() => setOverrides({})} className="text-xs text-slate-400 underline">
              Reset all word edits
            </button>
          )}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={renderPreview}
            disabled={render.kind === "busy" || length < 1}
            className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
          >
            {render.kind === "busy" ? "Rendering… this can take a minute" : "Render new version"}
          </button>
          {render.kind === "done" && <p role="status" className="text-sm text-emerald-300">{render.message}</p>}
          {render.kind === "error" && <p role="alert" className="text-sm text-red-300">{render.message}</p>}
          <p className="text-xs text-slate-500">
            Each render re-cuts from the original source with your settings. The previous version is replaced as the current file.
          </p>
        </div>
      </section>
    </div>
  );
}

function TrimRow({
  label,
  value,
  min,
  max,
  onChange,
  onNudge,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  onNudge: (delta: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-300">{label}</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onNudge(-0.5)} className="btn-secondary min-h-[40px] px-3 text-sm" aria-label={`Move ${label.toLowerCase()} back 0.5 seconds`}>−0.5s</button>
          <span className="w-16 text-center tabular-nums">{value.toFixed(1)}s</span>
          <button type="button" onClick={() => onNudge(0.5)} className="btn-secondary min-h-[40px] px-3 text-sm" aria-label={`Move ${label.toLowerCase()} forward 0.5 seconds`}>+0.5s</button>
        </div>
      </div>
      <input
        type="range"
        aria-label={`${label} time`}
        min={min}
        max={max}
        step={0.1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-violet-500"
      />
    </div>
  );
}

function pickSettings(saved: Saved): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (saved.aspect) out.aspect = saved.aspect;
  if (saved.template) out.template = saved.template;
  if (typeof saved.highlight === "boolean") out.highlight = saved.highlight;
  if (typeof saved.captions === "boolean") out.captions = saved.captions;
  if (typeof saved.title === "string") out.title = saved.title;
  if (typeof saved.brand === "string") out.brand = saved.brand;
  return out;
}
