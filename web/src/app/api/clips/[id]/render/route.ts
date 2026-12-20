import { NextResponse } from "next/server";
import { BackendError, backendJson, jobPath } from "@/lib/backend";
import { isSupabaseConfigured } from "@/lib/env";
import { parseRenderRequest } from "@/lib/editor";
import { loadOwnedClip } from "@/lib/clip-lookup";

// Starts a re-render with the editor's settings. The backend renders in the
// background; the client polls the status route below.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const { id } = await params;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const parsed = parseRenderRequest(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const settings = parsed.value;

  const owned = await loadOwnedClip(id);
  if (!owned.ok) return NextResponse.json({ error: owned.error }, { status: owned.status });
  const { clip, jobId, supabase } = owned;

  // Trims may only move inside the window the clip was cut from.
  const origStart = Number(clip.start_seconds);
  const origEnd = Number(clip.end_seconds);
  if (settings.start < origStart || settings.end > origEnd) {
    return NextResponse.json({ error: "Trim must stay inside the original clip." }, { status: 400 });
  }

  try {
    const started = await backendJson<{ renderId: string }>(
      `${jobPath(jobId)}/clips/${encodeURIComponent(clip.backend_filename)}/render`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start: settings.start,
          end: settings.end,
          aspect: settings.aspect,
          template: settings.template,
          highlight: settings.highlight,
          captions: settings.captions,
          title: settings.title || null,
          brand: settings.brand || null,
          overrides: settings.overrides,
        }),
      },
    );

    await supabase
      .from("clips")
      .update({ edit_options: settings as unknown as Record<string, unknown> })
      .eq("id", clip.id);

    return NextResponse.json({ renderId: started.renderId }, { status: 202 });
  } catch (err) {
    const status = err instanceof BackendError && err.status === 409 ? 409 : 502;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Render failed to start." }, { status });
  }
}
