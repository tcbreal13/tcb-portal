"use client";

import { useState, useTransition } from "react";
import { toggleTodo } from "./actions";

/** The tick box on a to-do. Read-only for everyone except the person it belongs to and Tim. */
export function TodoCheck({ projectId, todoId, done, canTick, label }: { projectId: string; todoId: string; done: boolean; canTick: boolean; label: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <input type="checkbox" className="todo-box" checked={done} disabled={!canTick || pending} aria-label={`${done ? "Reopen" : "Mark done"}: ${label}`}
        onChange={(e) => { const next = e.target.checked; setErr(null); start(async () => { const r = await toggleTodo(projectId, todoId, next); if (r.error) setErr(r.error); }); }} />
      {err && <span className="err" style={{ margin: 0, flexBasis: "100%" }}>{err}</span>}
    </>
  );
}
