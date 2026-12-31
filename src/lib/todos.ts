import type { SupabaseClient } from "@supabase/supabase-js";

export type Priority = "high" | "medium" | "low";
export const PRIORITIES: [Priority, string][] = [["high", "High"], ["medium", "Medium"], ["low", "Low"]];
export const PRIORITY_LABEL: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
export const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };
export const isPriority = (v: unknown): v is Priority => v === "high" || v === "medium" || v === "low";

export interface Todo { id: string; project_id: string; assignee_id: string; title: string; due_date: string | null; priority: Priority; done: boolean; done_at: string | null; notified_at: string | null; last_reminded_at: string | null; reminder_count: number; sort_order: number; created_at: string; created_by?: string | null; private?: boolean }
export interface Person { user_id: string; full_name: string; member_role: string }

export const ROLE_LABEL: Record<string, string> = { builder: "TCB", client: "Client", architect: "Architect / Designer", consultant: "Consultant", vendor: "Vendor" };
const ROLE_ORDER = ["builder", "client", "architect", "consultant", "vendor"];

/** Open items first; within those, high priority before medium before low, then by due date (undated last). */
export function sortTodos<T extends Pick<Todo, "done" | "priority" | "due_date" | "created_at">>(list: T[]): T[] {
  return list.slice().sort((a, b) =>
    Number(a.done) - Number(b.done)
    || (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
    || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")
    || a.created_at.localeCompare(b.created_at));
}

/** Every to-do on the job plus the people it can be assigned to. RLS limits both to viewers of Pre-development. */
export async function loadTodos(supabase: SupabaseClient, projectId: string): Promise<{ todos: Todo[]; people: Person[] }> {
  const [t, p] = await Promise.all([
    supabase.from("todos").select("*").eq("project_id", projectId),
    supabase.rpc("project_people", { p: projectId }),
  ]);
  const people = ((p.data ?? []) as Person[]).slice().sort((a, b) =>
    ROLE_ORDER.indexOf(a.member_role) - ROLE_ORDER.indexOf(b.member_role) || a.full_name.localeCompare(b.full_name));
  return { todos: sortTodos((t.data ?? []) as Todo[]), people };
}

/** Open items assigned to one person on this job (the count beside "To-do" in the menu). */
export async function myOpenTodos(supabase: SupabaseClient, projectId: string, userId: string): Promise<number> {
  const { count } = await supabase.from("todos").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("assignee_id", userId).eq("done", false);
  return count ?? 0;
}
