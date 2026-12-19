import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBackendUrl } from "@/lib/env";


type BackendClip = { file: string; start: number; end: number; title?: string; score?: number };
type BackendJob = { status: "queued" | "running" | "done" | "failed"; error: string | null; clips: BackendClip[]; logs: string[] };

const UUID = /^[0-9a-f-]{36}$/i;

// Returns the project with live status from the processing backend, and
// saves the finished clips so they survive a backend restart.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, status, error, backend_job_id, source_filename, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found." }, { status: 404 });

  if (!project.backend_job_id || project.status === "done" || project.status === "failed") {
    return NextResponse.json({ project, logs: [], clips: [] });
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
      return NextResponse.json({ project: { ...project, status: "failed" }, logs: [], clips: [] });
    }
    if (!res.ok) throw new Error(`Backend returned ${res.status}`);
    const job = (await res.json()) as BackendJob;

    await supabase
      .from("projects")
      .update({ status: job.status, error: job.error })
      .eq("id", id);

    return NextResponse.json({
      project: { ...project, status: job.status, error: job.error },
      logs: job.logs,
      clips: job.clips.map((c) => ({ ...c, url: `/api/projects/${id}/clips/${encodeURIComponent(c.file)}` })),
    });
  } catch {
    return NextResponse.json({
      project,
      logs: [],
      clips: [],
      warning: "Processing backend is unreachable right now. Status will update when it is back.",
    });
  }
}
