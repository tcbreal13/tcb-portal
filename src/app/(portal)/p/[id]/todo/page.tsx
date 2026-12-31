import { notFound } from "next/navigation";
import { getViewer, requireSection } from "@/lib/data";
import { fdate, todayISO } from "@/lib/format";
import { Pill } from "@/components/Pill";
import { AdminForm, DeleteButton } from "@/components/AdminForm";
import { PRIORITIES, PRIORITY_LABEL, ROLE_LABEL, loadTodos, type Todo } from "@/lib/todos";
import { addTodo, deleteTodo } from "./actions";
import { TodoCheck } from "./TodoCheck";
import { PrioritySelect } from "./PrioritySelect";

export const metadata = { title: "To-do" };

const PRI_KIND = { high: "crit", medium: "warn", low: "idle" } as const;

export default async function TodoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, { supabase, profile, user, viewAs }] = await Promise.all([requireSection(id, "predev"), getViewer()]);
  const isBuilder = profile.role === "builder";
  // Pre-development jobs for everyone on them; on other jobs only TCB, for its own (private) reply to-dos.
  if (!r || (!(r.project.project_types ?? []).includes("Pre-Development") && !(isBuilder && !viewAs))) notFound();
  const { todos, people } = await loadTodos(supabase, id);
  const today = todayISO();
  const open = todos.filter((t) => !t.done);
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const high = open.filter((t) => t.priority === "high");
  const mine = viewAs ? [] : open.filter((t) => t.assignee_id === user.id);
  const known = new Set(people.map((p) => p.user_id));
  const orphans = todos.filter((t) => !known.has(t.assignee_id));

  return (
    <>
      <div>
        <h1>To-do</h1>
        <p className="sub">Who owes what to keep approvals moving, highest priority first. Everyone on this job sees every list and can add items to any of them; tick off your own as you finish them.</p>
      </div>

      <div className="stats">
        <div className="stat"><span>Open items</span><b>{open.length}</b><span>across {people.length} {people.length === 1 ? "person" : "people"}</span></div>
        <div className="stat"><span>High priority</span><b>{high.length}</b>{overdue.length > 0 && <span>{overdue.length} overdue</span>}</div>
        {!viewAs && <div className="stat"><span>Yours</span><b>{mine.length}</b><span>{mine.length ? "open" : "nothing open"}</span></div>}
        <div className="stat"><span>Done</span><b>{todos.length - open.length}</b></div>
      </div>

      {people.map((p) => {
        const list = todos.filter((t) => t.assignee_id === p.user_id);
        const openN = list.filter((t) => !t.done).length;
        const isMe = !viewAs && p.user_id === user.id;
        return (
          <section key={p.user_id} className="panel">
            <div className="row nt">
              <div className="grow">
                <h2 style={{ margin: 0 }}>{p.full_name || "Unnamed"}{isMe ? " (you)" : ""}</h2>
                <div className="d">{ROLE_LABEL[p.member_role] ?? p.member_role}</div>
              </div>
              <Pill kind={openN ? "warn" : "good"}>{openN ? `${openN} open` : "All clear"}</Pill>
            </div>
            <div className="rows">
              {list.length === 0 && <p className="note" style={{ margin: "4px 0 0" }}>Nothing assigned yet.</p>}
              {list.map((t) => <Item key={t.id} id={id} t={t} today={today} canTick={!viewAs && (isBuilder || isMe)} canEdit={isBuilder && !viewAs} canRemove={!viewAs && (isBuilder || (t.created_by === user.id && !t.done && !t.private))} />)}
            </div>
            {!viewAs && (
              <details style={{ marginTop: 10 }}>
                <summary className="linkbtn" style={{ listStyle: "none" }}>{isMe ? "Add an item to your list" : `Add an item for ${p.full_name.split(" ")[0] || "this person"}`}</summary>
                <AdminForm action={addTodo.bind(null, id, p.user_id)} submit="Add" reset>
                  <label>What needs doing</label><input name="title" type="text" required maxLength={300} placeholder="Sign and return the Environmental Protection Measures sheet" />
                  <div className="grid2">
                    <div><label>Priority</label><select name="priority" defaultValue="medium">{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                    <div><label>Due (optional)</label><input name="due_date" type="date" /></div>
                  </div>
                </AdminForm>
              </details>
            )}
          </section>
        );
      })}

      {isBuilder && orphans.length > 0 && (
        <section className="panel">
          <h2>No longer on this job</h2>
          <div className="rows">{orphans.map((t) => <Item key={t.id} id={id} t={t} today={today} canTick={!viewAs} canEdit={!viewAs} canRemove={!viewAs} />)}</div>
        </section>
      )}
    </>
  );
}

function Item({ id, t, today, canTick, canEdit, canRemove }: { id: string; t: Todo; today: string; canTick: boolean; canEdit: boolean; canRemove: boolean }) {
  const late = !t.done && !!t.due_date && t.due_date < today;
  return (
    <div className={`row todo${t.done ? " done" : ""}`}>
      <TodoCheck projectId={id} todoId={t.id} done={t.done} canTick={canTick} label={t.title} />
      <div className="grow">
        <div className="t">{t.title}</div>
        {t.private && <div className="d">Only TCB sees this. It comes off when you reply on Messages.</div>}
        {(t.due_date || t.done) && <div className="d">{t.done ? `Done${t.done_at ? ` ${fdate(t.done_at)}` : ""}` : `Due ${fdate(t.due_date)}`}</div>}
      </div>
      {late && <Pill kind="crit">Overdue</Pill>}
      {canEdit && !t.done
        ? <PrioritySelect projectId={id} todoId={t.id} value={t.priority} />
        : <Pill kind={t.done ? "idle" : PRI_KIND[t.priority] ?? "warn"}>{PRIORITY_LABEL[t.priority] ?? "Medium"}</Pill>}
      {canRemove && <DeleteButton onDelete={deleteTodo.bind(null, id, t.id)} label="Remove" />}
    </div>
  );
}
