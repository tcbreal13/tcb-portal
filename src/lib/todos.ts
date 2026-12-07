import type { SupabaseClient } from "@supabase/supabase-js";

export interface Todo { id: string; project_id: string; assignee_id: string; title: string; due_date: string | null; done: boolean; done_at: string | null; notified_at: string | null; last_reminded_at: string | null; reminder_count: number; sort_order: number; created_at: string }
export interface Person { user_id: string; full_name: string; member_role: string }

export const ROLE_LABEL: Record<string, string> = { builder: "TCB", client: "Client", architect: "Architect / Designer", consultant: "Consultant" };
const ROLE_ORDER = ["builder", "client", "architect", "consultant"];

/** Every to-do on the job plus the people it can be assigned to. RLS limits both to viewers of Pre-development. */
export async function loadTodos(supabase: SupabaseClient, projectId: string): Promise<{ todos: Todo[]; people: Person[] }> {
  const [t, p] = await Promise.all([
    supabase.from("todos").select("*").eq("project_id", projectId).order("done").order("due_date", { nullsFirst: false }).order("sort_order").order("created_at"),
    supabase.rpc("project_people", { p: projectId }),
  ]);
  const people = ((p.data ?? []) as Person[]).slice().sort((a, b) =>
    ROLE_ORDER.indexOf(a.member_role) - ROLE_ORDER.indexOf(b.member_role) || a.full_name.localeCompare(b.full_name));
  return { todos: (t.data ?? []) as Todo[], people };
}

/** Open items assigned to one person on this job (the count beside "To-do" in the menu). */
export async function myOpenTodos(supabase: SupabaseClient, projectId: string, userId: string): Promise<number> {
  const { count } = await supabase.from("todos").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("assignee_id", userId).eq("done", false);
  return count ?? 0;
}
