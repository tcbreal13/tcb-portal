import { notFound } from "next/navigation";
import { getJobRecord, getViewer } from "@/lib/data";
import { ftime } from "@/lib/format";
import { Compose } from "./Compose";
import { DraftReply } from "./DraftReply";

export const metadata = { title: "Messages" };
// Posting a message drafts a reply and sends email after the response; give that room to finish.
export const maxDuration = 60;

export default async function Messages({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, { user, supabase, realRole, viewAs }] = await Promise.all([getJobRecord(id), getViewer()]);
  if (!r) notFound();
  // Builder only (never while previewing as a client): the newest suggested reply still waiting on this job.
  const isBuilder = realRole === "builder" && !viewAs;
  const { data: waiting } = isBuilder
    ? await supabase.from("message_drafts").select("message_id, body, note").eq("project_id", id).eq("state", "pending").order("created_at", { ascending: false }).limit(1)
    : { data: null };
  const draft = waiting?.[0] ?? null;
  const draftFor = draft ? r.messages.find((m) => m.id === draft.message_id) : null;
  return (
    <>
      <div><h1>Messages</h1><p className="sub">One thread per job, so decisions stay on the record.</p></div>
      <div className="panel">
        <div className="thread">
          {r.messages.length === 0 && <p className="note" style={{ margin: 0 }}>No messages yet. Start the thread below.</p>}
          {r.messages.map((m) => (
            <div className={`msg${m.sender_id === user.id ? " me" : ""}`} key={m.id}>
              <span className="meta">{m.sender_name || "Portal user"} · {ftime(m.created_at)}</span>{m.body}
            </div>
          ))}
        </div>
        {draft && draft.body && <DraftReply key={draft.message_id} projectId={id} messageId={draft.message_id} to={draftFor?.sender_name ?? ""} draft={draft.body} note={draft.note} />}
        <Compose projectId={id} />
      </div>
    </>
  );
}
