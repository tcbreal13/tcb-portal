import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailTodoAssigned, emailTodoReminder } from "@/lib/email";
import { sortTodos, type Priority } from "@/lib/todos";
import { sweepUnnotifiedMessages } from "@/lib/message-notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const EVERY_DAYS = 3;

/**
 * GET /api/cron/todo-reminders — run once a day by Vercel Cron (see vercel.json).
 * 1. Sends the request email for any open to-do that never got one (for example, items added outside the To-do page).
 * 2. Emails each person the to-dos that are still open and haven't had a request or reminder in the last three days,
 *    one email per person per job, and keeps doing so every three days until the item is ticked off.
 * 3. Sends any job-thread message email that failed or never went out (see sweepUnnotifiedMessages).
 * Safe to call more than once: every item records its last email, so nothing is sent twice.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let admin;
  try { admin = createAdminClient(); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }

  // First, so a problem with the to-do run below can never hold back a message email.
  const messages = await sweepUnnotifiedMessages().catch((e) => ({ pending: 0, error: e instanceof Error ? e.message : String(e) }));
  if (messages.error) console.error("message sweep failed", messages.error);

  const now = new Date();
  const cutoff = now.getTime() - EVERY_DAYS * 86400000;
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // YYYY-MM-DD in LA

  const { data, error } = await admin.from("todos")
    .select("id, project_id, assignee_id, created_by, title, due_date, priority, done, created_at, notified_at, last_reminded_at, reminder_count, projects(name, archived, project_types)")
    .eq("done", false);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type Row = { id: string; project_id: string; assignee_id: string; created_by: string | null; title: string; due_date: string | null; priority: Priority; done: boolean; created_at: string; notified_at: string | null; last_reminded_at: string | null; reminder_count: number; projects: unknown };
  type Group = { projectId: string; projectName: string; assigneeId: string; fresh: Row[]; stale: Row[] };
  const groups = new Map<string, Group>();
  for (const t of sortTodos((data ?? []) as Row[])) {
    const pj = (Array.isArray(t.projects) ? t.projects[0] : t.projects) as { name: string; archived: boolean; project_types: string[] | null } | null;
    if (!pj || pj.archived || !(pj.project_types ?? []).includes("Pre-Development")) continue;
    // Never emailed, and not something a person put on their own list: the request itself is still owed.
    const fresh = !t.notified_at && !t.last_reminded_at && t.created_by !== t.assignee_id;
    const stale = !fresh && new Date(t.last_reminded_at ?? t.notified_at ?? t.created_at).getTime() <= cutoff;
    if (!fresh && !stale) continue;
    const k = `${t.assignee_id}|${t.project_id}`;
    if (!groups.has(k)) groups.set(k, { projectId: t.project_id, projectName: pj.name, assigneeId: t.assignee_id, fresh: [], stale: [] });
    groups.get(k)![fresh ? "fresh" : "stale"].push(t);
  }

  let requests = 0, emails = 0, items = 0, skipped = 0;
  for (const g of groups.values()) {
    const [{ data: u }, { data: who }, { data: member }] = await Promise.all([
      admin.auth.admin.getUserById(g.assigneeId),
      admin.from("profiles").select("full_name, role").eq("id", g.assigneeId).maybeSingle(),
      admin.from("project_members").select("user_id").eq("project_id", g.projectId).eq("user_id", g.assigneeId).maybeSingle(),
    ]);
    const to = u?.user?.email;
    // Only people still on the job (or TCB) get email.
    if (!to || (!member && who?.role !== "builder")) { skipped++; continue; }
    const name = who?.full_name ?? "";
    for (const i of g.fresh) {
      const ok = await emailTodoAssigned({ to, name, projectId: g.projectId, projectName: g.projectName, title: i.title, due: i.due_date, priority: i.priority });
      if (!ok) { skipped++; continue; }
      requests++;
      await admin.from("todos").update({ notified_at: now.toISOString() }).eq("id", i.id);
    }
    if (!g.stale.length) continue;
    const ok = await emailTodoReminder({ to, name, projectId: g.projectId, projectName: g.projectName, today, items: g.stale.map((i) => ({ title: i.title, due: i.due_date, priority: i.priority })) });
    if (!ok) { skipped++; continue; }
    emails++; items += g.stale.length;
    for (const i of g.stale) await admin.from("todos").update({ last_reminded_at: now.toISOString(), reminder_count: i.reminder_count + 1 }).eq("id", i.id).eq("done", false);
  }
  return NextResponse.json({ ok: true, requests, emails, items, skipped, messagesResent: messages.pending });
}
