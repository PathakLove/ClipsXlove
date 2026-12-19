import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";


const UUID = /^[0-9a-f-]{36}$/i;
const SAFE_FILE = /^[A-Za-z0-9_\-.]+\.mp4$/;

// Streams a rendered clip after checking the caller owns the project.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  if (!isSupabaseConfigured()) return new Response("Service unavailable", { status: 503 });
  const { id, file } = await params;
  if (!UUID.test(id) || !SAFE_FILE.test(file)) {
    return new Response("Not found", { status: 404 });
  }

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("backend_job_id")
    .eq("id", id)
    .maybeSingle();
  if (!project?.backend_job_id) return new Response("Not found", { status: 404 });

  const upstream = await fetch(
    `${getBackendUrl()}/api/jobs/${encodeURIComponent(project.backend_job_id)}/clips/${encodeURIComponent(file)}`,
    { cache: "no-store" },
  );
  if (!upstream.ok || !upstream.body) return new Response("Not found", { status: 404 });

  return new Response(upstream.body, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
