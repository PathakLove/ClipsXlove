import { NextResponse } from "next/server";
import { BackendError, backendJson, jobPath } from "@/lib/backend";
import { isSupabaseConfigured } from "@/lib/env";
import { wordsInWindow, type TranscriptWord } from "@/lib/editor";
import { loadOwnedClip } from "@/lib/clip-lookup";

// Everything the editor needs: the clip's current file, its trim window, the
// saved settings, and the transcript words that fall inside the window.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const { id } = await params;
  const owned = await loadOwnedClip(id);
  if (!owned.ok) return NextResponse.json({ error: owned.error }, { status: owned.status });

  const { clip, jobId } = owned;
  try {
    const transcript = await backendJson<{ words: TranscriptWord[] }>(`${jobPath(jobId)}/transcript`);
    const start = Number(clip.start_seconds);
    const end = Number(clip.end_seconds);
    const current = clip.current_file ?? clip.backend_filename;
    return NextResponse.json({
      clip: {
        id: clip.id,
        projectId: clip.project_id,
        title: clip.title ?? "Clip",
        original: { start, end },
        currentFile: current,
        previewUrl: `/api/projects/${clip.project_id}/files/${encodeURIComponent(current)}`,
        thumbnailFile: clip.thumbnail_file,
        editOptions: clip.edit_options ?? {},
      },
      words: wordsInWindow(transcript.words, start, end),
    });
  } catch (err) {
    const status = err instanceof BackendError ? err.status : 500;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load the editor." }, { status: status === 404 ? 404 : 502 });
  }
}
