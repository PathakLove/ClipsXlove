import { NextResponse } from "next/server";
import { BackendError, backendJson, jobPath } from "@/lib/backend";
import { isSupabaseConfigured } from "@/lib/env";
import { loadOwnedClip } from "@/lib/clip-lookup";

// Grabs one frame from the clip's current file as the thumbnail (1280x720 JPEG).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const { id } = await params;

  let body: { time?: unknown };
  try {
    body = (await request.json()) as { time?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const time = Number(body.time);
  if (!Number.isFinite(time) || time < 0) {
    return NextResponse.json({ error: "Choose a frame to use as the thumbnail." }, { status: 400 });
  }

  const owned = await loadOwnedClip(id);
  if (!owned.ok) return NextResponse.json({ error: owned.error }, { status: owned.status });
  const { clip, jobId, supabase } = owned;
  const current = clip.current_file ?? clip.backend_filename;

  try {
    const result = await backendJson<{ file: string }>(
      `${jobPath(jobId)}/clips/${encodeURIComponent(current)}/thumbnail`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time }),
      },
    );
    await supabase.from("clips").update({ thumbnail_file: result.file }).eq("id", clip.id);
    return NextResponse.json({
      thumbnailFile: result.file,
      previewUrl: `/api/projects/${clip.project_id}/files/${encodeURIComponent(result.file)}`,
    });
  } catch (err) {
    const status = err instanceof BackendError && err.status === 404 ? 404 : 502;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not create the thumbnail." }, { status });
  }
}
