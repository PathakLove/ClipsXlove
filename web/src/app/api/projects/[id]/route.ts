import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";

type BackendClip = { file: string; start: number; end: number; title?: string; score?: number };
type BackendJob = { status: "queued" | "running" | "done" | "failed"; error: string | null; clips: BackendClip[]; logs: string[] };

const UUID = /^[0-9a-f-]{36}$/i;

// Returns the project with live status from the processing backend. When a
// job finishes, its clips are saved so they survive a backend restart.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { data: project } = await supabase
    .from("projects")
    .select("id, name, status, error, backend_job_id, source_filename, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { data: stored } = await supabase
    .from("clips")
    .select("id, backend_filename, title, start_seconds, end_seconds, score")
    .eq("project_id", id)
    .order("score", { ascending: false });

  const storedClips = (stored ?? []).map((c) => ({
    id: c.id,
    file: c.backend_filename,
    title: c.title ?? undefined,
    start: Number(c.start_seconds),
    end: Number(c.end_seconds),
    score: c.score === null ? undefined : Number(c.score),
    url: `/api/projects/${id}/clips/${encodeURIComponent(c.backend_filename)}`,
  }));

  if (!project.backend_job_id || project.status === "failed" || (project.status === "done" && storedClips.length > 0)) {
    return NextResponse.json({ project, logs: [], clips: storedClips });
  }

  try {
    const res = await fetch(`${getBackendUrl()}/api/jobs/${encodeURIComponent(project.backend_job_id)}`, {
      cache: "no-store",
    });
    if (res.status === 404) {
      // The backend restarted and lost its in-memory job list.
      await supabase
        .from("projects")
        .update({ status: "failed", error: "Processing job was lost (the backend restarted). Upload again." })
        .eq("id", id);
      return NextResponse.json({ project: { ...project, status: "failed" }, logs: [], clips: storedClips });
    }
    if (!res.ok) throw new Error(`Backend returned ${res.status}`);
    const job = (await res.json()) as BackendJob;

    await supabase.from("projects").update({ status: job.status, error: job.error }).eq("id", id);

    if (job.status === "done" && job.clips.length > 0) {
      await supabase.from("clips").upsert(
        job.clips.map((c) => ({
          project_id: id,
          owner_id: user.id,
          backend_filename: c.file,
          title: c.title ?? null,
          start_seconds: c.start,
          end_seconds: c.end,
          score: c.score ?? null,
        })),
        { onConflict: "project_id,backend_filename" },
      );
    }

    const { data: saved } = await supabase
      .from("clips")
      .select("id, backend_filename, title, start_seconds, end_seconds, score")
      .eq("project_id", id)
      .order("score", { ascending: false });

    return NextResponse.json({
      project: { ...project, status: job.status, error: job.error },
      logs: job.logs,
      clips: (saved ?? []).map((c) => ({
        id: c.id,
        file: c.backend_filename,
        title: c.title ?? undefined,
        start: Number(c.start_seconds),
        end: Number(c.end_seconds),
        score: c.score === null ? undefined : Number(c.score),
        url: `/api/projects/${id}/clips/${encodeURIComponent(c.backend_filename)}`,
      })),
    });
  } catch {
    return NextResponse.json({
      project,
      logs: [],
      clips: storedClips,
      warning: "Processing backend is unreachable right now. Status will update when it is back.",
    });
  }
}
