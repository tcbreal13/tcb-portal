"use client";

import { useState, useTransition } from "react";
import { setCallItemDone } from "./actions";

export function CallCheck({ id, done, label }: { id: string; done: boolean; label: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <input type="checkbox" className="todo-box" checked={done} disabled={pending} aria-label={`${done ? "Reopen" : "Mark done"}: ${label}`}
        onChange={(e) => { const next = e.target.checked; setErr(null); start(async () => { const r = await setCallItemDone(id, next); if (r.error) setErr(r.error); }); }} />
      {err && <span className="err" style={{ margin: 0, flexBasis: "100%" }}>{err}</span>}
    </>
  );
}
