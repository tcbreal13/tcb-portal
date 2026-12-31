"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/data";
import { requireBuilder, str, dateOrNull } from "@/lib/builder";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailTodoAssigned } from "@/lib/email";
import { isPriority, type Priority } from "@/lib/todos";

type R = { error?: string; ok?: string } | null;
const bust = (id: string) => revalidatePath(`/p/${id}`, "layout");

/** Anyone on a pre-development job adds an item to a list on that job. The database checks they are on the job; only Tim can add on other jobs. */
export async function addTodo(projectId: string, assigneeId: string, _p: R, f: FormData): Promise<R> {
  const { supabase, user, profile, viewAs } = await getViewer();
  if (viewAs) return { error: "You're previewing — nothing is saved." };
  if (profile.role !== "builder") {
    // Participants add items on pre-development jobs only; the database also checks they are on the job.
    const { data: job } = await supabase.from("projects").select("project_types").eq("id", projectId).maybeSingle();
    if (!((job?.project_types ?? []) as string[]).includes("Pre-Development")) return { error: "To-do lists are only open on pre-development jobs." };
  }
  const title = str(f, "title").slice(0, 300);
  if (!title) return { error: "Write what needs doing." };
  const due = dateOrNull(f, "due_date");
  const p = str(f, "priority");
  const priority: Priority = isPriority(p) ? p : "medium";
  const { data: row, error } = await supabase.from("todos").insert({ project_id: projectId, assignee_id: assigneeId, title, due_date: due, priority, created_by: user.id }).select("id").single();
  bust(projectId);
  if (error || !row) return { error: error?.message ?? "Could not add it." };
  if (assigneeId === user.id) return { ok: "Added." }; // your own list: no email to yourself, reminders still apply

  // Send the request to the person it belongs to. The item is saved either way.
  try {
    const admin = createAdminClient();
    const [{ data: u }, { data: who }, { data: job }] = await Promise.all([
      admin.auth.admin.getUserById(assigneeId),
      supabase.from("profiles").select("full_name").eq("id", assigneeId).maybeSingle(),
      supabase.from("projects").select("name").eq("id", projectId).maybeSingle(),
    ]);
    const to = u?.user?.email;
    if (!to) return { ok: "Added. No email address on file, so nothing was sent." };
    const sent = await emailTodoAssigned({ to, name: who?.full_name ?? "", projectId, projectName: job?.name ?? "your project", title, due, priority });
    if (!sent) return { ok: "Added. The email could not be sent." };
    await supabase.from("todos").update({ notified_at: new Date().toISOString() }).eq("id", row.id);
    return { ok: `Added and emailed to ${who?.full_name || "them"}.` };
  } catch (e) {
    console.error("todo email failed", e);
    return { ok: "Added. The email could not be sent." };
  }
}

/** Tim changes how urgent an item is. */
export async function setTodoPriority(projectId: string, todoId: string, priority: Priority) {
  const { supabase, viewAs } = await requireBuilder();
  if (viewAs || !isPriority(priority)) return;
  await supabase.from("todos").update({ priority }).eq("id", todoId).eq("project_id", projectId);
  bust(projectId);
}

/** Tim removes any item; a participant can remove an open item they added themselves (enforced by the database). */
export async function deleteTodo(projectId: string, todoId: string) {
  const { supabase, viewAs } = await getViewer();
  if (viewAs) return;
  await supabase.from("todos").delete().eq("id", todoId).eq("project_id", projectId);
  bust(projectId);
}

/** Tick or un-tick. The database only allows it for the person the item belongs to, or Tim. */
export async function toggleTodo(projectId: string, todoId: string, done: boolean): Promise<{ error?: string }> {
  const { supabase, viewAs } = await getViewer();
  if (viewAs) return { error: "You're previewing — nothing is saved. Exit preview to make changes." };
  const { data, error } = await supabase.rpc("set_todo_done", { t: todoId, d: done });
  bust(projectId);
  if (error) return { error: error.message };
  return data ? {} : { error: "Only the person this is assigned to can tick it off." };
}
