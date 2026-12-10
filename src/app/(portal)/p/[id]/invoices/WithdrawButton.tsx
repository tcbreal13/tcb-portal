"use client";

import { useState, useTransition } from "react";
import { withdrawInvoice } from "./actions";

export function WithdrawButton({ projectId, invoiceId }: { projectId: string; invoiceId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="btn ghost sm" disabled={pending}
        onClick={() => { if (confirm("Withdraw this invoice? You can submit a corrected one afterwards.")) start(async () => { const r = await withdrawInvoice(projectId, invoiceId); setErr(r?.error ?? null); }); }}>
        {pending ? "…" : "Withdraw"}
      </button>
      {err && <span className="err" style={{ margin: 0 }}>{err}</span>}
    </>
  );
}
