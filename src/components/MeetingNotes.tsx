import type { ReactNode } from "react";
import type { MeetingNote } from "@/lib/types";
import { fweekday } from "@/lib/format";
import { DeleteButton } from "@/components/AdminForm";

/** **bold** inside a line; everything else is plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part);
}

/** Renders the light markdown the notes are stored in: "## " headings, "- " bullets (two spaces per level), **bold**. */
function NoteBody({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let items: { level: number; text: string }[] = [];
  const flush = () => {
    if (!items.length) return;
    const list = items; items = [];
    out.push(<ul key={`u${out.length}`}>{list.map((it, i) => <li key={i} style={it.level ? { marginLeft: it.level * 18 } : undefined}>{inline(it.text)}</li>)}</ul>);
  };
  for (const raw of text.split("\n")) {
    const bullet = raw.match(/^(\s*)- (.*)$/);
    if (bullet) { items.push({ level: Math.floor(bullet[1].length / 2), text: bullet[2] }); continue; }
    flush();
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) out.push(<h3 key={`h${out.length}`}>{line.slice(3)}</h3>);
    else out.push(<p key={`p${out.length}`}>{inline(line)}</p>);
  }
  flush();
  return <div className="mn-body">{out}</div>;
}

/** Meeting notes for one job. Only ever rendered for administrators; the page passes an empty list to everyone else. */
export function MeetingNotes({ notes, onDelete }: { notes: MeetingNote[]; onDelete: (noteId: string) => () => Promise<{ error?: string }> }) {
  return (
    <div className="panel">
      <div className="row nt">
        <div className="grow"><h2 style={{ margin: 0 }}>Meeting notes</h2></div>
        <span className="pill idle">Administrators only</span>
      </div>
      <p className="sub" style={{ marginBottom: 6 }}>Summaries of recorded meetings, site walks and calls on this job. Clients and consultants cannot see these.</p>
      {notes.length === 0 && <p className="note" style={{ margin: 0 }}>No meeting notes yet.</p>}
      {notes.map((n) => (
        <details className="mn" key={n.id}>
          <summary>
            <span className="t">{n.title}</span>
            <span className="d">{[fweekday(n.meeting_date), n.meeting_time, n.duration].filter(Boolean).join(" · ")}</span>
          </summary>
          <NoteBody text={n.summary} />
          {n.action_items?.length > 0 && (
            <div className="mn-body">
              <h3>Action items</h3>
              <ul>{n.action_items.map((a, i) => <li key={i}>{a.title}{a.who ? <span style={{ color: "var(--muted)" }}> · {a.who}</span> : null}</li>)}</ul>
            </div>
          )}
          <div className="row" style={{ borderTop: 0, paddingBottom: 0 }}>
            <div className="grow">{n.source_url && <a href={n.source_url} target="_blank" rel="noopener" className="note">Open the recording</a>}</div>
            <DeleteButton onDelete={onDelete(n.id)} label="Remove" />
          </div>
        </details>
      ))}
    </div>
  );
}
