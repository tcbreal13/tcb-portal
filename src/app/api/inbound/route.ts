import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyWebhook, htmlToText, extractFromEmail, type ProjectHint } from "@/lib/inbound";
import { ensureTrack } from "@/lib/predev-server";
import { AGENCIES, GENERAL_TRACK, PERMITS_INBOX, PROJECT_INBOX } from "@/lib/predev";
import { emailPredevSuggestion } from "@/lib/email";
import { CALLS_INBOX, bareAddress, processCall } from "@/lib/calls";

export const runtime = "nodejs";
export const maxDuration = 60;
const INBOX = PERMITS_INBOX;

/**
 * POST /api/inbound — Resend "email.received" webhook for tcbbuilder.com. Verifies the signature and fetches the body, then:
 * - permits@: lets Claude file it under a job + agency and stores it as a PENDING suggestion.
 *   Nothing reaches the client until Tim accepts it.
 * - tim@ (the project inbox): the same, for any correspondence about a job in any phase, but without the heads-up email
 *   to Tim. Mail that fits none of the job's tracks goes under "Project correspondence".
 * - Both: a to-do the email completes is ticked (straight away when TCB sent the email and the to-do is TCB's own,
 *   otherwise on accept), and asks aimed at Tim are offered as new to-dos on accept.
 * - calls@: phone messages and transcripts from the receptionist service. Builder-only, see lib/calls.ts.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers, process.env.RESEND_WEBHOOK_SECRET ?? "")) return NextResponse.json({ error: "Bad signature" }, { status: 401 });

  let evt: { type?: string; data?: { email_id?: string; from?: string; to?: string[]; subject?: string; created_at?: string; received_for?: string[] } };
  try { evt = JSON.parse(raw); } catch { return NextResponse.json({ error: "Bad JSON" }, { status: 400 }); }
  if (evt.type !== "email.received" || !evt.data?.email_id) return NextResponse.json({ ok: true, skipped: evt.type });

  const admin = createAdminClient();
  const emailId = evt.data.email_id;
  const { data: dupe } = await admin.from("inbound_emails").select("id").eq("resend_id", emailId).maybeSingle();
  if (dupe) return NextResponse.json({ ok: true, duplicate: true });

  // Full content (the webhook only carries metadata).
  const key = process.env.RESEND_INBOUND_KEY || process.env.RESEND_API_KEY;
  const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) { console.error("inbound fetch failed", res.status, await res.text().catch(() => "")); return NextResponse.json({ error: "Could not fetch email" }, { status: 502 }); }
  const m = (await res.json()) as { from?: string; to?: string[]; cc?: string[]; bcc?: string[]; subject?: string; text?: string | null; html?: string | null; created_at?: string; received_for?: string[] | null; attachments?: { filename?: string | null }[] | null };

  // Phone calls. received_for covers mail auto-forwarded from another mailbox, where To: is still the original address.
  const sentTo = [...(m.to ?? evt.data.to ?? []), ...(m.cc ?? []), ...(m.bcc ?? []), ...(m.received_for ?? evt.data.received_for ?? [])].map(bareAddress);
  if (sentTo.includes(CALLS_INBOX)) {
    const { data: call, error } = await admin.from("calls").insert({
      resend_id: emailId, received_at: m.created_at ?? evt.data.created_at ?? new Date().toISOString(),
      from_addr: (m.from ?? evt.data.from ?? "").slice(0, 300), subject: (m.subject ?? evt.data.subject ?? "").slice(0, 500),
      body: ((m.text && m.text.trim()) || htmlToText(m.html ?? "")).slice(0, 100000),
      attachments: (m.attachments ?? []).map((a) => a.filename ?? "").filter(Boolean),
    }).select("id").single();
    if (error?.code === "23505") return NextResponse.json({ ok: true, duplicate: true });
    if (error || !call) return NextResponse.json({ error: error?.message ?? "insert failed" }, { status: 500 }); // Resend retries
    // Saved. Read it after answering, so a slow read can't make Resend send it again.
    after(() => processCall(admin, call.id));
    return NextResponse.json({ ok: true, call: true });
  }

  // The domain accepts mail for any name, so stray mail (e.g. newsletters to someone@tcbbuilder.com) lands here too.
  // Only take in mail for the permits inbox or the project inbox. If no tcbbuilder.com address is visible at all it was BCC'd to us, so keep it.
  const rcpts = [...(m.to ?? evt.data.to ?? []), ...(m.cc ?? []), ...(m.bcc ?? [])].map((a) => a.toLowerCase());
  const ours = rcpts.filter((a) => a.includes(`@${INBOX.split("@")[1]}`));
  if (ours.length && !ours.some((a) => a.includes(INBOX) || a.includes(PROJECT_INBOX))) return NextResponse.json({ ok: true, skipped: "not for the permits or project inbox" });
  // Which inbox: the project inbox takes anything about a job; permits stays agency mail. (sentTo also covers a BCC that Resend reports.)
  const inbox: "permits" | "project" = sentTo.includes(PROJECT_INBOX) && !sentTo.includes(INBOX) ? "project" : "permits";
  const from = m.from ?? evt.data.from ?? "", subject = m.subject ?? evt.data.subject ?? "", receivedAt = m.created_at ?? evt.data.created_at ?? new Date().toISOString();
  const body = (m.text && m.text.trim()) || htmlToText(m.html ?? "");

  const { data: row, error: insErr } = await admin.from("inbound_emails").insert({
    resend_id: emailId, received_at: receivedAt, from_addr: from.slice(0, 300), to_addr: (m.to ?? evt.data.to ?? []).join(", ").slice(0, 300),
    subject: subject.slice(0, 500), body: body.slice(0, 60000),
  }).select("id").single();
  if (insErr || !row) return NextResponse.json({ error: insErr?.message ?? "insert failed" }, { status: 500 });

  // Jobs + what we already know about each (contacts, case numbers) to help Claude match.
  // Also each job's own tracks (HOA, insurance claim…) and open to-dos, so claim mail files and a reply can tick its to-do.
  const [{ data: projects }, { data: tracks }, { data: todos }, { data: people }, { data: tcbAddrs }] = await Promise.all([
    admin.from("projects").select("id, name, address").eq("archived", false),
    admin.from("predev_tracks").select("project_id, agency, label, contact_email, case_number"),
    admin.from("todos").select("id, project_id, assignee_id, title").eq("done", false),
    admin.from("profiles").select("id, full_name, role"),
    admin.from("builder_emails").select("email"),
  ]);
  const standard = new Set(AGENCIES.map((a) => a.key as string));
  const person = new Map((people ?? []).map((p) => [p.id as string, { name: (p.full_name as string) || "", role: p.role as string }]));
  const hints: ProjectHint[] = (projects ?? []).map((p) => ({
    id: p.id, name: p.name, address: p.address ?? "",
    contacts: (tracks ?? []).filter((t) => t.project_id === p.id && t.contact_email).map((t) => t.contact_email),
    cases: (tracks ?? []).filter((t) => t.project_id === p.id && t.case_number).map((t) => t.case_number),
    tracks: (tracks ?? []).filter((t) => t.project_id === p.id && !standard.has(t.agency)).map((t) => ({ key: t.agency, label: t.label })),
    todos: (todos ?? []).filter((t) => t.project_id === p.id).map((t) => ({ id: t.id, title: t.title, who: person.get(t.assignee_id)?.name || "unassigned" })),
  }));

  let ex;
  try { ex = await extractFromEmail({ from, subject, date: receivedAt.slice(0, 10), body, inbox }, hints); }
  catch (e) { console.error("extract failed", e); await admin.from("inbound_emails").update({ status: "unsorted" }).eq("id", row.id); return NextResponse.json({ ok: true, extracted: false }); }

  // To-dos this email completes. Mail sent from TCB's own address ticks TCB's own to-dos straight away (it is Tim's
  // reply going out). Anything else waits with the suggestion and is ticked when Tim accepts it.
  const done = (todos ?? []).filter((t) => ex.todo_ids.includes(t.id));
  const sender = bareAddress(from);
  const fromTcb = (tcbAddrs ?? []).some((b) => String(b.email).toLowerCase() === sender);
  const ticked: typeof done = [];
  if (fromTcb) {
    const now = new Date().toISOString();
    for (const t of done.filter((t) => person.get(t.assignee_id)?.role === "builder")) {
      const { error } = await admin.from("todos").update({ done: true, done_at: now, done_by: t.assignee_id }).eq("id", t.id).eq("done", false);
      if (error) console.error("todo tick failed", t.id, error.message); else ticked.push(t);
    }
  }
  const waiting = done.filter((t) => !ticked.includes(t));
  const brief = (l: typeof done) => l.map((t) => ({ id: t.id as string, title: t.title as string }));
  if (waiting.length) ex.proposed = { ...ex.proposed, todos_done: brief(waiting) };
  if (ticked.length) ex.proposed = { ...ex.proposed, todos_ticked: brief(ticked) };

  if (!ex.relevant) { await admin.from("inbound_emails").update({ status: "ignored", extracted: ex }).eq("id", row.id); return NextResponse.json({ ok: true, ignored: true }); }
  if (!ex.project_id) { await admin.from("inbound_emails").update({ status: "unsorted", extracted: ex }).eq("id", row.id); }
  else {
    // Project-inbox mail that fits no track still needs a home on the job.
    if (!ex.agency && inbox === "project") ex.agency = GENERAL_TRACK.key;
    const trackId = ex.agency ? await ensureTrack(admin, ex.project_id, ex.agency, ex.agency === GENERAL_TRACK.key ? GENERAL_TRACK.label : undefined) : null;
    await admin.from("predev_activity").insert({
      project_id: ex.project_id, track_id: trackId, activity_date: ex.activity_date ?? receivedAt.slice(0, 10), summary: ex.summary,
      source: "email", state: "pending", email_id: row.id, email_from: from.slice(0, 300), email_subject: subject.slice(0, 300), proposed: ex.proposed,
    });
    await admin.from("inbound_emails").update({ status: "suggested", project_id: ex.project_id, agency: ex.agency, extracted: ex }).eq("id", row.id);
  }

  const projectName = (projects ?? []).find((p) => p.id === ex.project_id)?.name ?? null;
  const trackLabel = ex.agency ? (tracks ?? []).find((t) => t.project_id === ex.project_id && t.agency === ex.agency)?.label ?? AGENCIES.find((a) => a.key === ex.agency)?.label ?? (ex.agency === GENERAL_TRACK.key ? GENERAL_TRACK.label : ex.agency) : null;
  // Heads-up email to Tim: permits@ only. Mail to the project inbox (tim@) is mostly Tim's own correspondence that he
  // copied in, so it is filed quietly and waits on the portal for review.
  if (inbox === "permits") await emailPredevSuggestion({ projectId: ex.project_id, projectName, agency: trackLabel, summary: ex.summary, from, subject, todosTicked: ticked.map((t) => t.title), todosWaiting: waiting.map((t) => t.title) }).catch((e) => console.error(e));
  return NextResponse.json({ ok: true, project: ex.project_id, agency: ex.agency, todos_ticked: ticked.length });
}
