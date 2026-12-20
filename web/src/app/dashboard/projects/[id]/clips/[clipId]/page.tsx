import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ClipEditor } from "./clip-editor";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function ClipPage({ params }: { params: Promise<{ id: string; clipId: string }> }) {
  const { id, clipId } = await params;
  if (!UUID.test(id) || !UUID.test(clipId)) notFound();

  const supabase = await createClient();
  const { data: clip } = await supabase
    .from("clips")
    .select("id, title, project_id, projects!inner(name)")
    .eq("id", clipId)
    .eq("project_id", id)
    .maybeSingle();
  if (!clip) notFound();

  const { data: yt } = await supabase.from("youtube_connections").select("owner_id").maybeSingle();
  const projectName = (clip.projects as unknown as { name: string }).name;

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`/dashboard/projects/${id}`} className="text-sm text-slate-400 hover:text-white">
        ← Back to {projectName}
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight md:text-3xl">Edit clip</h1>
      <p className="mt-1 text-sm text-slate-400">{clip.title ?? "Untitled clip"}</p>
      <div className="mt-8">
        <ClipEditor clipId={clip.id} projectId={id} defaultTitle={clip.title ?? "Clip"} youtubeConnected={Boolean(yt)} />
      </div>
    </div>
  );
}
