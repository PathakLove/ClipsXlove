import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";

const UUID = /^[0-9a-f-]{36}$/i;
// Only the file types the backend produces for a project. Names are checked before use.
const SAFE_FILE = /^(clip|render)_[A-Za-z0-9]+\.mp4$|^thumb_[0-9a-f]{8}\.jpg$/;

// Streams a project's preview file (clip, render or thumbnail) after an ownership check.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  if (!isSupabaseConfigured()) return new Response("Service unavailable", { status: 503 });
  const { id, file } = await params;
  if (!UUID.test(id) || !SAFE_FILE.test(file)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("backend_job_id")
    .eq("id", id)
    .maybeSingle();
  if (!project?.backend_job_id) return new Response("Not found", { status: 404 });

  const upstream = await fetch(
    `${getBackendUrl()}/api/jobs/${encodeURIComponent(project.backend_job_id)}/files/${encodeURIComponent(file)}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) return new Response("Not found", { status: 404 });

  return new Response(upstream.body, {
    headers: {
      "Content-Type": file.endsWith(".jpg") ? "image/jpeg" : "video/mp4",
      "Cache-Control": "private, no-store",
    },
  });
}
