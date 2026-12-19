import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBackendUrl, isSupabaseConfigured } from "@/lib/env";
import { validateYoutubeMeta } from "@/lib/validation";
import { YoutubeError } from "@/lib/youtube/oauth";
import { getFreshAccessToken } from "@/lib/youtube/store";
import { sendClipBody, startResumableUpload } from "@/lib/youtube/upload";

const UUID = /^[0-9a-f-]{36}$/i;
const STATUS: Record<string, number> = { config: 503, not_connected: 409, reconnect: 401, quota: 429, upload: 502 };

// Uploads one generated clip to the user's YouTube channel. Runs only after the
// user has ticked the confirmation box; the server re-checks it.
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const clipId = String(body.clipId ?? "");
  const title = String(body.title ?? "");
  const description = String(body.description ?? "");
  const privacy = String(body.privacy ?? "private");
  const check = validateYoutubeMeta({ title, description, privacy, confirmed: body.confirmed === true });
  if (!UUID.test(clipId)) return NextResponse.json({ error: "Choose a clip." }, { status: 400 });
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { data: clip } = await supabase
    .from("clips")
    .select("id, backend_filename, project_id, projects!inner(backend_job_id)")
    .eq("id", clipId)
    .maybeSingle();
  const jobId = (clip?.projects as unknown as { backend_job_id: string | null } | undefined)?.backend_job_id;
  if (!clip || !jobId) return NextResponse.json({ error: "Clip not found." }, { status: 404 });

  const { data: record } = await supabase
    .from("youtube_uploads")
    .insert({ owner_id: user.id, clip_id: clip.id, title: title.trim(), privacy, status: "uploading" })
    .select("id")
    .single();

  const failRecord = async (message: string) => {
    if (record) await supabase.from("youtube_uploads").update({ status: "failed", error: message }).eq("id", record.id);
  };

  try {
    const { accessToken } = await getFreshAccessToken();

    const clipRes = await fetch(
      `${getBackendUrl()}/api/jobs/${encodeURIComponent(jobId)}/clips/${encodeURIComponent(clip.backend_filename)}`,
      { cache: "no-store" },
    );
    const size = Number(clipRes.headers.get("content-length"));
    if (!clipRes.ok || !clipRes.body || !Number.isFinite(size) || size <= 0) {
      throw new YoutubeError("upload", "The rendered clip is no longer available. Re-generate it and try again.");
    }

    const meta = { title: title.trim(), description, privacy: privacy as "private" | "unlisted" | "public" };
    const session = await startResumableUpload(accessToken, meta, size);
    const videoId = await sendClipBody(session, accessToken, clipRes.body, size);

    if (record) {
      await supabase.from("youtube_uploads").update({ status: "done", youtube_video_id: videoId }).eq("id", record.id);
    }
    return NextResponse.json({ videoId, url: `https://youtu.be/${videoId}` });
  } catch (err) {
    const error = err instanceof YoutubeError ? err : new YoutubeError("upload", "Upload failed unexpectedly.");
    await failRecord(error.message);
    return NextResponse.json({ error: error.message, code: error.code }, { status: STATUS[error.code] ?? 500 });
  }
}
