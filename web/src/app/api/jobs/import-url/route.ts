import { NextResponse } from "next/server";
import { fetch as undiciFetch } from "undici";
import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";
import { checkImportUrl, safeAgent } from "@/lib/import-url";
import { MAX_UPLOAD_BYTES, parseProcessingOptions, validateProjectName } from "@/lib/validation";

// Imports a video from a direct https link the user has rights to. Platform
// links are refused, the destination must be public, redirects are not followed,
// and the file streams straight to the processing server.
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.confirmed !== true) {
    return NextResponse.json({ error: "Confirm that you have permission to use this video." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const check = checkImportUrl(String(body.url ?? ""));
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const name = String(body.name ?? "").trim() || check.filename;
  const nameCheck = validateProjectName(name);
  if (!nameCheck.ok) return NextResponse.json({ error: nameCheck.error }, { status: 400 });
  const options = parseProcessingOptions(body);
  if (!options.ok) return NextResponse.json({ error: options.error }, { status: 400 });

  let upstream;
  try {
    upstream = await undiciFetch(check.url, {
      dispatcher: safeAgent,
      redirect: "manual",
      headers: { Accept: "video/*,application/octet-stream;q=0.9" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const message = err instanceof Error && /private address/.test(err.message)
      ? "That address is not public, so it cannot be imported."
      : "Could not reach that link.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel();
    return NextResponse.json({ error: "Redirects are not followed. Paste the final direct link to the video file." }, { status: 400 });
  }
  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel();
    return NextResponse.json({ error: `The link returned an error (${upstream.status}).` }, { status: 400 });
  }
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.startsWith("video/") && !contentType.startsWith("application/octet-stream")) {
    await upstream.body.cancel();
    return NextResponse.json({ error: "The link does not point to a video file." }, { status: 400 });
  }
  const size = Number(upstream.headers.get("content-length"));
  if (!Number.isFinite(size) || size <= 0) {
    await upstream.body.cancel();
    return NextResponse.json({ error: "The server did not report the file size, so the import was refused." }, { status: 400 });
  }
  if (size > MAX_UPLOAD_BYTES) {
    await upstream.body.cancel();
    return NextResponse.json({ error: "File is larger than the 2 GB limit." }, { status: 413 });
  }

  const { data: project, error: insertError } = await supabase
    .from("projects")
    .insert({
      owner_id: user.id,
      name,
      source_filename: check.filename,
      source_bytes: size,
      status: "queued",
      options: options.value,
    })
    .select("id")
    .single();
  if (insertError || !project) {
    await upstream.body.cancel();
    return NextResponse.json({ error: "Could not create the project." }, { status: 500 });
  }

  const query = new URLSearchParams({
    filename: check.filename,
    min_seconds: String(options.value.min_seconds),
    max_seconds: String(options.value.max_seconds),
    max_clips: String(options.value.max_clips),
    template: options.value.template,
    highlight: String(options.value.highlight),
  });
  try {
    const res = await fetch(`${getBackendUrl()}/api/jobs/raw?${query.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "Content-Length": String(size) },
      body: upstream.body as unknown as ReadableStream,
      duplex: "half",
      signal: AbortSignal.timeout(30 * 60 * 1000),
    } as RequestInit & { duplex: "half" });
    if (!res.ok) throw new Error(`Processing server rejected the import (${res.status}).`);
    const { id } = (await res.json()) as { id: string };
    await supabase.from("projects").update({ backend_job_id: id, status: "running" }).eq("id", project.id);
    return NextResponse.json({ projectId: project.id, jobId: id }, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Import failed.";
    await supabase.from("projects").update({ status: "failed", error: message }).eq("id", project.id);
    return NextResponse.json({ error: message, projectId: project.id }, { status: 502 });
  }
}
