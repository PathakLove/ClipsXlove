"use client";

import { useActionState } from "react";
import { deleteProject, renameProject, type ActionResult } from "../actions";

export function ProjectManage({ projectId, name }: { projectId: string; name: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(renameProject, null);

  return (
    <div className="glass mt-8 grid gap-6 rounded-2xl p-5 md:grid-cols-2">
      <form action={action} className="space-y-3">
        <input type="hidden" name="id" value={projectId} />
        <label className="block">
          <span className="mb-1.5 block text-sm text-slate-300">Rename project</span>
          <div className="flex gap-2">
            <input name="name" defaultValue={name} maxLength={80} required className="field" />
            <button type="submit" disabled={pending} className="btn-secondary shrink-0 disabled:opacity-60">
              Save
            </button>
          </div>
        </label>
        {state && !state.ok && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
        {state?.ok && <p role="status" className="text-sm text-emerald-300">Saved.</p>}
      </form>

      <form
        action={deleteProject}
        onSubmit={(e) => {
          if (!window.confirm("Delete this project and its clips? This cannot be undone.")) e.preventDefault();
        }}
        className="flex flex-col justify-end gap-3"
      >
        <input type="hidden" name="id" value={projectId} />
        <p className="text-sm text-slate-400">
          Deleting removes the project and its clip records. Files on the processing server are removed when the job is cleared.
        </p>
        <button type="submit" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-200 transition hover:bg-red-500/20">
          Delete project
        </button>
      </form>
    </div>
  );
}
