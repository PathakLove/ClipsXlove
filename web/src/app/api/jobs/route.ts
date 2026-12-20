import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";
import { parseProcessingOptions, validateProjectName, validateVideoFile } from "@/lib/validation";


// Accepts a video upload from a signed-in user, creates a project row, and
// forwards the file to the processing backend. Nothing is faked: if the
// backend is down, the project is marked failed with the real error.
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Malformed upload." }, { status: 400 });
  }

  const file = form.get("file");
  const rawName = String(form.get("name") ?? "");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a video file to upload." }, { status: 400 });
  }

  const fileCheck = validateVideoFile({ name: file.name, size: file.size });
  if (!fileCheck.ok) return NextResponse.json({ error: fileCheck.error }, { status: 400 });

  const nameCheck = validateProjectName(rawName || file.name);
  if (!nameCheck.ok) return NextResponse.json({ error: nameCheck.error }, { status: 400 });

  const fields = Object.fromEntries(
    ["min_seconds", "max_seconds", "max_clips", "template", "highlight"].map((k) => [k, form.get(k) ?? undefined]),
  );
  // An unchecked checkbox is absent from the form, so absence means "off" here.
  fields.highlight = form.has("highlight") ? "true" : "false";
  const options = parseProcessingOptions(fields);
  if (!options.ok) return NextResponse.json({ error: options.error }, { status: 400 });

  const { data: project, error: insertError } = await supabase
    .from("projects")
    .insert({
      owner_id: user.id,
      name: (rawName || file.name).trim(),
      source_filename: file.name,
      source_bytes: file.size,
      status: "queued",
      options: options.value,
    })
    .select("id")
    .single();

  if (insertError || !project) {
    return NextResponse.json({ error: "Could not create the project." }, { status: 500 });
  }

  try {
    const upstream = new FormData();
    upstream.append("file", file, file.name);
    for (const [key, value] of Object.entries(options.value)) upstream.append(key, String(value));
    const res = await fetch(`${getBackendUrl()}/api/jobs`, { method: "POST", body: upstream });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Backend rejected the upload (${res.status}): ${detail.slice(0, 200)}`);
    }
    const body = (await res.json()) as { id: string };
    await supabase
      .from("projects")
      .update({ backend_job_id: body.id, status: "running" })
      .eq("id", project.id);
    return NextResponse.json({ projectId: project.id, jobId: body.id }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Processing backend unreachable.";
    await supabase
      .from("projects")
      .update({ status: "failed", error: message })
      .eq("id", project.id);
    return NextResponse.json({ error: message, projectId: project.id }, { status: 502 });
  }
}
