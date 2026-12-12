"use client";

import { useActionState, useTransition } from "react";
import { postMessage, dismissDraft } from "../actions";

/** Builder only: Claude's suggested reply to the latest message, ready to edit and send. Nothing goes out until Send. */
export function DraftReply({ projectId, messageId, to, draft, note }: { projectId: string; messageId: string; to: string; draft: string; note: string | null }) {
  const [state, action, pending] = useActionState(postMessage.bind(null, projectId), null);
  const [dismissing, start] = useTransition();
  return (
    <form action={action} className="draft">
      <label htmlFor="draft-body">Suggested reply to {to || "this message"} <span className="note">· drafted by Claude, not sent yet</span></label>
      <textarea id="draft-body" name="body" defaultValue={draft} rows={4} required />
      {note && <p className="note" style={{ margin: "6px 0 0" }}>Check before sending: {note}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn" disabled={pending || dismissing}>{pending ? "Sending…" : "Send reply"}</button>
        <button type="button" className="btn ghost" disabled={pending || dismissing} onClick={() => start(() => dismissDraft(projectId, messageId))}>{dismissing ? "Dismissing…" : "Dismiss"}</button>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
    </form>
  );
}
