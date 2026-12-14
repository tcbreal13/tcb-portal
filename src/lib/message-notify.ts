import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { anthropic, MODEL, REPLY_SYSTEM } from "@/lib/claude";
import { emailMessageToBuilder, emailMessageToMember } from "@/lib/email";
import { ROLE_LABEL } from "@/lib/todos";

type Who = { full_name: string; role: string };
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const todayLA = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

/**
 * The builder replied on a job thread: every suggested reply still waiting on that job is settled and its to-do
 * ticked off. Runs with the builder's own client (RLS allows it), before the page re-renders.
 */
export async function resolveReplyDrafts(supabase: SupabaseClient, projectId: string, builderId: string) {
  const { data: open } = await supabase.from("message_drafts").select("message_id, todo_id").eq("project_id", projectId).eq("state", "pending");
  if (!open?.length) return;
  const now = new Date().toISOString();
  await supabase.from("message_drafts").update({ state: "sent", resolved_at: now }).eq("project_id", projectId).eq("state", "pending");
  const todoIds = open.map((d) => d.todo_id).filter(Boolean) as string[];
  if (todoIds.length) await supabase.from("todos").update({ done: true, done_at: now, done_by: builderId }).in("id", todoIds).eq("done", false);
}

/** Claude's suggested reply. Returns empty strings if it can't be drafted; nothing here is ever sent on its own. */
async function draftReply(admin: SupabaseClient, projectId: string, senderName: string, senderRole: string): Promise<{ reply: string; note: string }> {
  const [{ data: project }, { data: thread }, { data: cos }, { data: update }] = await Promise.all([
    admin.from("projects").select("name, address, client_names, description, current_phase, schedule_status, schedule_note, target_completion").eq("id", projectId).maybeSingle(),
    admin.from("messages").select("body, created_at, profiles(full_name, role)").eq("project_id", projectId).order("created_at", { ascending: false }).limit(25),
    admin.from("change_orders").select("code, title, amount, status, sent_date, decided_date").eq("project_id", projectId).order("sent_date", { ascending: false }).limit(15),
    admin.from("updates").select("update_date, body").eq("project_id", projectId).order("update_date", { ascending: false }).limit(1),
  ]);
  const lines = (thread ?? []).slice().reverse().map((m) => {
    const p = one(m.profiles as unknown as Who | Who[]);
    return `[${String(m.created_at).slice(0, 10)}] ${p?.role === "builder" ? "Builder (TCB)" : p?.full_name || "Portal user"}: ${String(m.body).slice(0, 2000)}`;
  });
  const record = { today: todayLA(), project, changeOrders: cos ?? [], latestWeeklyUpdate: one(update) };
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 700, system: REPLY_SYSTEM,
    messages: [{ role: "user", content: `JOB RECORD (JSON):\n${JSON.stringify(record)}\n\nTHREAD (oldest first):\n${lines.join("\n")}\n\nDraft the builder's reply to the latest message, from ${senderName || "a portal user"}${senderRole ? ` (${senderRole})` : ""}.` }],
  }, { timeout: 25_000, maxRetries: 0 }); // the email to Tim waits on this, so it must never hang
  const text = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  try {
    const out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { reply?: unknown; note?: unknown };
    return { reply: typeof out.reply === "string" ? out.reply.trim().slice(0, 4000) : "", note: typeof out.note === "string" ? out.note.trim().slice(0, 400) : "" };
  } catch { return { reply: "", note: "" }; }
}

/**
 * Runs after a message is saved (the sender doesn't wait for it).
 * - The builder posted: email everyone else on the job.
 * - Anyone else posted: draft a reply for the builder, put it on the builder's to-do list, and email the builder.
 * Failures are logged and never affect the message itself.
 *
 * Every message records when its email went out (messages.notified_at). If the email fails, or this never gets to run,
 * the stamp stays empty and the daily job sends it again with `emailOnly` (no second draft or to-do).
 */
export async function notifyNewMessage(projectId: string, messageId: string, opts: { emailOnly?: boolean } = {}) {
  const admin = createAdminClient();
  const stamp = async () => {
    const { error } = await admin.from("messages").update({ notified_at: new Date().toISOString() }).eq("id", messageId);
    if (error) console.error("message notified_at not saved", error.message);
  };
  const [{ data: m }, { data: project }] = await Promise.all([
    admin.from("messages").select("id, body, sender_id, profiles(full_name, role)").eq("id", messageId).maybeSingle(),
    admin.from("projects").select("name").eq("id", projectId).maybeSingle(),
  ]);
  if (!m) return;
  const sender = one(m.profiles as unknown as Who | Who[]);
  const projectName = project?.name ?? "your project";
  const body = String(m.body);

  if (sender?.role === "builder") {
    const { data: members, error: memErr } = await admin.from("project_members").select("user_id, profiles(full_name, role)").eq("project_id", projectId);
    let allSent = !memErr;
    for (const mem of members ?? []) {
      const p = one(mem.profiles as unknown as Who | Who[]);
      if (mem.user_id === m.sender_id || p?.role === "builder") continue;
      try {
        const { data: u } = await admin.auth.admin.getUserById(mem.user_id);
        const to = u?.user?.email;
        if (to && !(await emailMessageToMember({ to, name: p?.full_name ?? "", senderName: sender.full_name || "TCB", projectId, projectName, body }))) allSent = false;
      } catch (e) { allSent = false; console.error("message email failed", e); }
    }
    if (allSent) await stamp();
    return;
  }

  // Someone other than TCB wrote. Their role on this job, for the email and the draft.
  const { data: mem } = await admin.from("project_members").select("member_role").eq("project_id", projectId).eq("user_id", m.sender_id).maybeSingle();
  const roleLabel = ROLE_LABEL[mem?.member_role ?? ""] ?? "";
  const senderName = sender?.full_name ?? "";

  let draft = { reply: "", note: "" };
  if (opts.emailOnly) {
    // A retry: reuse whatever was drafted the first time, and leave the to-do list alone.
    const { data: saved } = await admin.from("message_drafts").select("body, note").eq("message_id", m.id).maybeSingle();
    draft = { reply: saved?.body ?? "", note: saved?.note ?? "" };
  } else {
  try { draft = await draftReply(admin, projectId, senderName, roleLabel); } catch (e) { console.error("reply draft failed", e); }

  try {
    const { data: builder } = await admin.from("profiles").select("id").eq("role", "builder").order("created_at").limit(1).maybeSingle();
    // One waiting reply per job: a newer message replaces the earlier suggestion and reuses its to-do.
    const { data: earlier } = await admin.from("message_drafts").select("message_id, todo_id").eq("project_id", projectId).eq("state", "pending");
    let todoId: string | null = (earlier ?? []).map((d) => d.todo_id as string | null).find(Boolean) ?? null;
    if (earlier?.length) await admin.from("message_drafts").update({ state: "superseded", resolved_at: new Date().toISOString() }).eq("project_id", projectId).eq("state", "pending");

    const snippet = body.replace(/\s+/g, " ").trim();
    const title = `Reply to ${senderName || "portal message"}: "${snippet.length > 120 ? snippet.slice(0, 117) + "…" : snippet}"`.slice(0, 300);
    if (builder) {
      if (todoId) {
        const { data: kept } = await admin.from("todos").update({ title }).eq("id", todoId).eq("done", false).select("id").maybeSingle();
        if (!kept) todoId = null;
      }
      if (!todoId) {
        // notified_at is set because the message email below is the notice; the daily job then only sends reminders.
        const { data: t, error } = await admin.from("todos").insert({ project_id: projectId, assignee_id: builder.id, title, priority: "medium", due_date: todayLA(), private: true, notified_at: new Date().toISOString() }).select("id").single();
        if (error) console.error("reply to-do failed", error.message);
        todoId = t?.id ?? null;
      }
    }
    const { error: dErr } = await admin.from("message_drafts").insert({ message_id: m.id, project_id: projectId, body: draft.reply, note: draft.note || null, todo_id: todoId });
    if (dErr) console.error("reply draft save failed", dErr.message);
  } catch (e) { console.error("reply to-do/draft failed", e); }
  }

  const sent = await emailMessageToBuilder({ senderName, senderRole: roleLabel, projectId, projectName, body, draft: draft.reply, note: draft.note }).catch((e) => { console.error("message email failed", e); return false; });
  if (sent) await stamp();
}

/**
 * Safety net, run by the daily job: any message whose email never went out is sent now.
 * Messages from the last ten minutes are left alone, since their own notification may still be running.
 */
export async function sweepUnnotifiedMessages(limit = 25): Promise<{ pending: number; error?: string }> {
  const admin = createAdminClient();
  const before = new Date(Date.now() - 10 * 60000).toISOString();
  const { data, error } = await admin.from("messages").select("id, project_id").is("notified_at", null).lt("created_at", before).order("created_at").limit(limit);
  if (error) return { pending: 0, error: error.message };
  for (const m of data ?? []) await notifyNewMessage(m.project_id, m.id, { emailOnly: true }).catch((e) => console.error("message resend failed", e));
  return { pending: data?.length ?? 0 };
}
