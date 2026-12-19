import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ALLOWED_VIDEO_EXTENSIONS, MAX_UPLOAD_BYTES } from "@/lib/validation";
import { StatusBadge } from "@/components/status-badge";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, status, source_filename, created_at")
    .order("created_at", { ascending: false })
    .limit(20);

  const list = projects ?? [];
  const counts = {
    total: list.length,
    running: list.filter((p) => p.status === "queued" || p.status === "running").length,
    done: list.filter((p) => p.status === "done").length,
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-400">Welcome back</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">{user?.email}</h1>
        </div>
        <Link href="/dashboard/new" className="btn-primary">
          New project
        </Link>
      </header>

      <section aria-label="Usage" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Projects" value={counts.total} />
        <Stat label="Processing" value={counts.running} />
        <Stat label="Completed" value={counts.done} />
      </section>

      <section aria-label="Recent projects" className="mt-10">
        <h2 className="text-lg font-medium">Recent projects</h2>
        {list.length === 0 ? (
          <div className="glass mt-4 rounded-2xl p-8 text-center">
            <p className="text-slate-300">No projects yet.</p>
            <p className="mt-2 text-sm text-slate-400">
              Upload a long video and ClipsXlove will look for the strongest moments.
            </p>
            <Link href="/dashboard/new" className="btn-primary mt-6 inline-flex">
              Upload your first video
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
            {list.map((p) => (
              <li key={p.id}>
                <Link href={`/dashboard/projects/${p.id}`} className="flex items-center justify-between gap-4 bg-white/[0.02] px-5 py-4 transition hover:bg-white/[0.05]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-slate-400">{p.source_filename}</span>
                  </span>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-10 text-xs text-slate-500">
        Limits: files up to {Math.round(MAX_UPLOAD_BYTES / 1024 / 1024 / 1024)} GB, formats {ALLOWED_VIDEO_EXTENSIONS.join(", ")}.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="glass rounded-2xl p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

