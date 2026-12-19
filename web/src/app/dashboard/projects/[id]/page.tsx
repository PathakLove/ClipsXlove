import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ProjectStatus } from "./project-status";
import { ProjectManage } from "./project-manage";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, status, source_filename")
    .eq("id", id)
    .maybeSingle();
  if (!project) notFound();

  const { data: yt } = await supabase.from("youtube_connections").select("owner_id").maybeSingle();
  const youtubeConnected = Boolean(yt);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/dashboard" className="text-sm text-slate-400 hover:text-white">
        ← Back to projects
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight md:text-3xl">{project.name}</h1>
      <p className="mt-1 text-sm text-slate-400">{project.source_filename}</p>
      <div className="mt-8">
        <ProjectStatus projectId={project.id} initialStatus={project.status} youtubeConnected={youtubeConnected} />
      </div>
      <ProjectManage projectId={project.id} name={project.name} />
    </div>
  );
}
