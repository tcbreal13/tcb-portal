import crypto from "node:crypto";
import { anthropic, MODEL } from "@/lib/claude";
import { AGENCIES, PREDEV_STATUSES, type Proposed } from "@/lib/predev";

/* ---------- Resend (Svix) webhook signature ---------- */
/** Verifies svix-id / svix-timestamp / svix-signature against the raw body. Secret is the "whsec_…" value from Resend. */
export function verifyWebhook(raw: string, h: Headers, secret: string): boolean {
  const id = h.get("svix-id"), ts = h.get("svix-timestamp"), sig = h.get("svix-signature");
  if (!id || !ts || !sig || !secret) return false;
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 5 * 60) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto.createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  return sig.split(" ").some((part) => {
    const [, v] = part.split(",");
    if (!v) return false;
    const a = Buffer.from(v), b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

/* ---------- body helpers ---------- */
export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}

/* ---------- Claude extraction ---------- */
export interface ProjectHint {
  id: string; name: string; address: string; contacts: string[]; cases: string[];
  /** Tracks this job has beyond the standard agencies (HOA review, insurance claim, design, owner coordination…). */
  tracks?: { key: string; label: string }[];
  /** Open to-dos on the job, so an email that completes one can tick it off. */
  todos?: { id: string; title: string; who: string }[];
}
export interface Extracted {
  project_id: string | null; agency: string | null; activity_date: string | null;
  summary: string; proposed: Proposed; relevant: boolean;
  /** Ids of open to-dos on the matched job that this email completes. */
  todo_ids: string[];
}

const SYSTEM = `You file emails for TCB Development, a Los Angeles residential builder, into its pre-development tracker.
Each job may have these agency tracks: ${AGENCIES.map((a) => `"${a.key}" = ${a.label} (${a.hint})`).join("; ")}.
Statuses: ${PREDEV_STATUSES.map((s) => `"${s[0]}" (${s[1]})`).join(", ")}.

A job may also list extra tracks of its own (for example an HOA review, an insurance claim, design, or owner coordination). Mail that belongs to one of those tracks is filed the same way, under that track's key.
A job may list open to-dos. Tim often copies this inbox on his own replies so that the matching to-do is ticked off.

Given one email (often sent or forwarded by Tim, so the real sender may be inside the body) and the list of jobs, return ONLY a JSON object:
{"relevant": boolean,            // true for permits/entitlements/agency approvals, for mail that belongs to one of a job's extra tracks, or when it completes a listed to-do; false otherwise
 "project_id": string|null,      // id from the job list, matched by street address, job name, case number or contact; null if unsure
 "agency": string|null,          // one of the agency keys above, or the key of an extra track listed for THAT job; null if unsure
 "todo_ids": string[],           // ids of that job's open to-dos this email completes; [] if none
 "new_todos": [{"title": string, "due_date": "YYYY-MM-DD"|null}], // things this email asks Tim or TCB to do, answer, confirm, attend or supply that are not already on the open to-do list; [] if none
 "activity_date": "YYYY-MM-DD"|null, // date the agency action happened (the email's date if nothing more specific)
 "summary": string,              // one or two plain sentences for a client-facing timeline, e.g. "Coastal Commission requested a $4,850 CDP filing fee, due Nov 15." No greetings, no email boilerplate.
 "proposed": {                   // only include keys the email actually supports
   "status": string, "submitted_date": "YYYY-MM-DD", "est_completion": "YYYY-MM-DD", "case_number": string,
   "contact": {"name": string, "email": string, "phone": string},
   "fee_requested": {"description": string, "amount": number, "date": "YYYY-MM-DD"},
   "fee_paid": {"description": string, "amount": number, "date": "YYYY-MM-DD"}
 }}
A to-do is completed only when this email is itself the thing the to-do asks for (the to-do says to reply to, confirm with, send to or answer someone, and this email is that message, to that person, on that subject), or when the email plainly states the task has been done. A promise to do it later, a related email on the same subject, or a reply that leaves the to-do's point unanswered does not complete it. When unsure, leave todo_ids empty.
A new to-do is a direct ask, question, deadline or invitation aimed at Tim or TCB, including one buried at the end of an email about something else. Write it as one short instruction that names the person and any date ("Confirm to Keith Butler that 5 sets of gear will be on site for the 1/4 inspection"). Do not add one for something Tim himself says in the email he has already done, for anything already on the open to-do list, or for general information. At most 5.
The SENT TO line says which inbox received the email. "permits" is for permits, entitlements and agency approvals. "project" is the general job inbox: any correspondence about a job is relevant there, in any phase (client, architect, consultant, subcontractor, supplier, insurer, attorney, inspector), and "agency" may stay null when no listed track fits.
Never invent amounts, dates or case numbers. If the agency asks for a fee, that is fee_requested; a receipt or payment confirmation is fee_paid. Contact = the agency person handling the file (not Tim).`;

export async function extractFromEmail(e: { from: string; subject: string; date: string; body: string; inbox?: "permits" | "project" }, projects: ProjectHint[]): Promise<Extracted> {
  const jobs = projects.map((p) => `- id=${p.id} | ${p.name} | ${p.address}${p.cases.length ? ` | case #s: ${p.cases.join(", ")}` : ""}${p.contacts.length ? ` | contacts: ${p.contacts.join(", ")}` : ""}`
    + (p.tracks?.length ? `\n    extra tracks: ${p.tracks.map((t) => `"${t.key}" = ${t.label}`).join("; ")}` : "")
    + (p.todos?.length ? `\n    open to-dos:\n${p.todos.map((t) => `      - id=${t.id} | ${t.who} | ${t.title}`).join("\n")}` : "")).join("\n");
  const msg = await anthropic().messages.create({
    model: MODEL, max_tokens: 1100, system: SYSTEM,
    messages: [{ role: "user", content: `JOBS:\n${jobs}\n\nEMAIL\nSENT TO: ${e.inbox ?? "permits"}\nFrom: ${e.from}\nDate: ${e.date}\nSubject: ${e.subject}\n\n${e.body.slice(0, 14000)}` }],
  });
  const text = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let out: Partial<Extracted> & { new_todos?: unknown } = {};
  try { out = JSON.parse(json); } catch { /* fall through to a safe default */ }
  const job = out.project_id ? projects.find((p) => p.id === out.project_id) : undefined;
  // An agency key must be a standard one or a track this job already has; a to-do must be an open one on this job.
  const agencyKeys = new Set([...AGENCIES.map((a) => a.key as string), ...(job?.tracks ?? []).map((t) => t.key)]);
  const openTodos = new Set((job?.todos ?? []).map((t) => t.id));
  const todoIds = Array.isArray(out.todo_ids) ? [...new Set(out.todo_ids.filter((t): t is string => typeof t === "string" && openTodos.has(t)))] : [];
  // The to-do keys of "proposed" are only ever set by our own code, never taken from the model's "proposed".
  const proposed = { ...((out.proposed && typeof out.proposed === "object" ? out.proposed : {}) as Proposed) };
  delete proposed.todos_done; delete proposed.todos_ticked; delete proposed.todos_new;
  const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const newTodos = (Array.isArray(out.new_todos) ? out.new_todos : [])
    .filter((t): t is { title: string; due_date?: unknown } => !!t && typeof t === "object" && typeof (t as { title?: unknown }).title === "string" && (t as { title: string }).title.trim().length > 0)
    .slice(0, 5).map((t) => ({ title: t.title.trim().slice(0, 300), due_date: iso(t.due_date) }));
  if (job && newTodos.length) proposed.todos_new = newTodos;
  return {
    relevant: out.relevant !== false || todoIds.length > 0,
    todo_ids: todoIds,
    project_id: job ? job.id : null,
    agency: out.agency && agencyKeys.has(out.agency) ? out.agency : null,
    activity_date: typeof out.activity_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(out.activity_date) ? out.activity_date : null,
    summary: (out.summary || e.subject || "Email received").slice(0, 600),
    proposed,
  };
}
