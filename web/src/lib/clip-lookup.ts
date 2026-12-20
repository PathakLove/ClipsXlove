import { createClient } from "@/lib/supabase/server";

export const UUID = /^[0-9a-f-]{36}$/i;

export type ClipRow = {
  id: string;
  project_id: string;
  backend_filename: string;
  current_file: string | null;
  thumbnail_file: string | null;
  title: string | null;
  start_seconds: number;
  end_seconds: number;
  edit_options: Record<string, unknown> | null;
  projects: { backend_job_id: string | null } | { backend_job_id: string | null }[] | null;
};

// Loads a clip the signed-in user owns, with its project's backend job id.
// RLS does the ownership check; a missing row means "not yours or not found".
export async function loadOwnedClip(id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Sign in required.", status: 401 as const };
  if (!UUID.test(id)) return { ok: false as const, error: "Clip not found.", status: 404 as const };

  const { data } = await supabase
    .from("clips")
    .select(
      "id, project_id, backend_filename, current_file, thumbnail_file, title, start_seconds, end_seconds, edit_options, projects!inner(backend_job_id)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return { ok: false as const, error: "Clip not found.", status: 404 as const };

  const project = Array.isArray(data.projects) ? data.projects[0] : data.projects;
  const jobId = project?.backend_job_id ?? null;
  if (!jobId) return { ok: false as const, error: "This clip has no processing job.", status: 409 as const };

  return { ok: true as const, supabase, userId: user.id, clip: data as ClipRow, jobId };
}
