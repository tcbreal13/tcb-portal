import { requireBuilder } from "@/lib/builder";
import { fdate } from "@/lib/format";
import { DeleteButton } from "@/components/AdminForm";
import { Pill } from "@/components/Pill";
import { callerLabel, groupItems, jobName, laDate, laWhen, loadOpenItems, telHref, type Call, type CallHead, type CallItem, type OpenItem } from "@/lib/calls";
import { CallCheck } from "./CallCheck";
import { deleteCall } from "./actions";

export const metadata = { title: "Calls" };

type CallRow = Call & Pick<CallHead, "projects"> & { call_items: CallItem[] };

/** Builder only: what the phone calls left to do, and the calls themselves. */
export default async function CallsPage() {
  const { supabase } = await requireBuilder();
  const [items, { data, error }] = await Promise.all([
    loadOpenItems(supabase),
    supabase.from("calls").select("*, projects(name), call_items(*)").order("received_at", { ascending: false }).limit(60),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as CallRow[];
  const shown = new Set(rows.map((c) => c.id));
  const calls = rows.filter((c) => !c.same_call_as || !shown.has(c.same_call_as));
  const { urgent, callbacks, todos } = groupItems(items);
  const today = laDate();

  return (
    <main style={{ marginTop: 22 }}>
      <div>
        <h1>Calls</h1>
        <p className="sub">What your phone calls left you to do. Items stay here, and in the 7 AM weekday email, until you tick them off. Clients can&rsquo;t see this page.</p>
      </div>
      <div className="stats">
        <div className="stat"><span>Urgent</span><b>{urgent.length}</b></div>
        <div className="stat"><span>Call backs</span><b>{callbacks.length}</b></div>
        <div className="stat"><span>To-do</span><b>{todos.length}</b></div>
      </div>
      {items.length === 0 && <div className="panel"><p style={{ margin: 0 }}>{calls.length ? "Nothing open. You're caught up." : "No calls yet. Messages and transcripts sent to calls@tcbbuilder.com show up here."}</p></div>}
      <Section title="Urgent" items={urgent} today={today} />
      <Section title="Call backs" items={callbacks} today={today} />
      <Section title="To-do" items={todos} today={today} />

      {calls.length > 0 && (
        <section>
          <h2>Recent calls</h2>
          {calls.map((c) => {
            const parts = [c, ...rows.filter((r) => r.same_call_as === c.id).reverse()];
            return (
              <details className="panel" key={c.id} style={{ marginBottom: 8 }}>
                <summary>{c.status === "read" ? callerLabel(c) : c.subject || "(no subject)"} <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>— {[jobName(c), laWhen(c.received_at)].filter(Boolean).join(" · ")}{c.status === "new" ? " · being read" : c.status === "failed" ? " · read this one yourself" : ""}</span></summary>
                {c.summary && <p style={{ margin: "8px 0" }}>{c.summary}</p>}
                {(c.caller_phone || c.caller_email) && <p className="note" style={{ margin: "0 0 8px" }}><Phone n={c.caller_phone} />{c.caller_phone && c.caller_email ? " · " : ""}{c.caller_email}</p>}
                {c.call_items.length > 0 && <div className="rows">{c.call_items.map((i) => (
                  <div key={i.id} className={`row todo${i.done ? " done" : ""}`}><CallCheck id={i.id} done={i.done} label={i.title} /><div className="grow"><div className="t">{i.title}</div></div></div>
                ))}</div>}
                {parts.map((p) => (
                  <div key={p.id}>
                    <p className="note" style={{ margin: "10px 0 0" }}>{p.subject || "(no subject)"} · {p.from_addr}{p.attachments.length ? ` · attached: ${p.attachments.join(", ")}` : ""}</p>
                    <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "var(--body)", fontSize: 13, maxHeight: 320, overflow: "auto", background: "var(--sunk)", padding: 10, margin: "4px 0 8px" }}>{p.body || "(empty email)"}</pre>
                  </div>
                ))}
                <DeleteButton onDelete={deleteCall.bind(null, c.id)} label="Delete call" />
              </details>
            );
          })}
        </section>
      )}
    </main>
  );
}

function Phone({ n }: { n: string }) {
  const href = telHref(n);
  return href ? <a href={href}>{n}</a> : <>{n}</>;
}

function Section({ title, items, today }: { title: string; items: OpenItem[]; today: string }) {
  if (!items.length) return null;
  return (
    <section className="panel">
      <h2>{title} <span className="count">{items.length}</span></h2>
      <div className="rows">
        {items.map((i) => (
          <div key={i.id} className="row todo">
            <CallCheck id={i.id} done={i.done} label={i.title} />
            <div className="grow">
              <div className="t">{i.title}</div>
              <div className="d">{callerLabel(i.call)}{i.call?.caller_phone && <> · <Phone n={i.call.caller_phone} /></>}{jobName(i.call) && ` · ${jobName(i.call)}`} · {laWhen(i.call?.received_at ?? i.created_at)}{i.due_date && ` · due ${fdate(i.due_date)}`}</div>
            </div>
            {i.due_date && i.due_date < today ? <Pill kind="crit">Overdue</Pill> : i.urgent && <Pill kind="crit">Urgent</Pill>}
          </div>
        ))}
      </div>
    </section>
  );
}
