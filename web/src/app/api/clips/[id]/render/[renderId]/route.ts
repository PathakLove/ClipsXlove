import { NextResponse } from "next/server";
import { BackendError, backendJson, jobPath } from "@/lib/backend";
import { isSupabaseConfigured } from "@/lib/env";
import { loadOwnedClip } from "@/lib/clip-lookup";

const RENDER_ID = /^[0-9a-f]{8}$/;

type RenderStatus = { status: "queued" | "running" | "done" | "failed"; error: string | null; file: string | null };

// Polls a render. When it finishes, the clip's current file moves to the new render.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; renderId: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const { id, renderId } = await params;
  if (!RENDER_ID.test(renderId)) return NextResponse.json({ error: "Render not found." }, { status: 404 });

  const owned = await loadOwnedClip(id);
  if (!owned.ok) return NextResponse.json({ error: owned.error }, { status: owned.status });
  const { clip, jobId, supabase } = owned;

  try {
    const state = await backendJson<RenderStatus>(`${jobPath(jobId)}/renders/${renderId}`);
    if (state.status === "done" && state.file) {
      await supabase.from("clips").update({ current_file: state.file }).eq("id", clip.id);
      return NextResponse.json({
        status: "done",
        file: state.file,
        previewUrl: `/api/projects/${clip.project_id}/files/${encodeURIComponent(state.file)}`,
      });
    }
    return NextResponse.json({ status: state.status, error: state.error });
  } catch (err) {
    const status = err instanceof BackendError && err.status === 404 ? 404 : 502;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not read render status." }, { status });
  }
}
