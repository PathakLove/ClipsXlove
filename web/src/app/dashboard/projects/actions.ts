"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { validateProjectName } from "@/lib/validation";

const UUID = /^[0-9a-f-]{36}$/i;

export type ActionResult = { ok: true } | { ok: false; error: string };

// RLS limits both actions to the signed-in user's own projects.
export async function renameProject(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "");
  if (!UUID.test(id)) return { ok: false, error: "Project not found." };
  const check = validateProjectName(name);
  if (!check.ok) return { ok: false, error: check.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .update({ name: name.trim() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: "Could not rename the project." };
  if (!data) return { ok: false, error: "Project not found." };

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/projects/${id}`);
  return { ok: true };
}

export async function deleteProject(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/dashboard");

  const supabase = await createClient();
  // Clips and YouTube upload history cascade from the project row.
  await supabase.from("projects").delete().eq("id", id);

  revalidatePath("/dashboard");
  redirect("/dashboard");
}
