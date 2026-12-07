"use client";

import { useTransition } from "react";
import { PRIORITIES, type Priority } from "@/lib/todos";
import { setTodoPriority } from "./actions";

/** Tim changes an item's priority in place. Everyone else sees a pill instead. */
export function PrioritySelect({ projectId, todoId, value }: { projectId: string; todoId: string; value: Priority }) {
  const [pending, start] = useTransition();
  return (
    <select className={`todo-pri ${value}`} value={value} disabled={pending} aria-label="Priority"
      onChange={(e) => { const next = e.target.value as Priority; start(async () => { await setTodoPriority(projectId, todoId, next); }); }}>
      {PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}
