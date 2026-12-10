import { notFound, redirect } from "next/navigation";
import { getJobRecord, getViewer } from "@/lib/data";
import { canSubmitInvoices, firstAllowedPath } from "@/lib/access";
import { fdate, todayISO } from "@/lib/format";
import { Pill } from "@/components/Pill";
import { AdminForm } from "@/components/AdminForm";
import { FileDrop } from "@/components/FileDrop";
import { INVOICE_BUCKET, invoiceStatus, loadInvoices, money, total } from "@/lib/invoices";
import { submitInvoice } from "./actions";
import { WithdrawButton } from "./WithdrawButton";

export const metadata = { title: "Invoices" };

/** Where consultants, architects and vendors on a pre-development job send their invoices. Each person sees only their own. */
export default async function InvoicesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, { supabase, user, profile, realRole, viewAs }] = await Promise.all([getJobRecord(id), getViewer()]);
  if (!r) notFound();
  // Tim works from the builder page; clients have no invoice page at all.
  if (realRole === "builder" && !viewAs) redirect(`/p/${id}/manage/invoices`);
  if (!canSubmitInvoices(r.tier, r.project.project_types)) redirect(firstAllowedPath(`/p/${id}`, r.access));

  const list = viewAs ? [] : await loadInvoices(supabase, id, user.id);
  const by = (s: string) => list.filter((i) => i.status === s);
  const review = by("submitted"), approved = by("approved"), paid = by("paid"), returned = by("returned");

  return (
    <>
      <div>
        <h1>Invoices</h1>
        <p className="sub">Submit every invoice for {r.project.name} here. TCB pays from what is submitted on the portal, so an invoice sent only by email is not in line for payment. Only you and TCB see your invoices.</p>
      </div>

      <div className="stats">
        <div className="stat"><span>In review</span><b>{money(total(review))}</b><span>{review.length} invoice{review.length === 1 ? "" : "s"}</span></div>
        <div className="stat"><span>Approved, to be paid</span><b>{money(total(approved))}</b><span>{approved.length} invoice{approved.length === 1 ? "" : "s"}</span></div>
        <div className="stat"><span>Paid</span><b>{money(total(paid))}</b><span>{paid.length} invoice{paid.length === 1 ? "" : "s"}</span></div>
        {returned.length > 0 && <div className="stat"><span>Sent back to you</span><b>{returned.length}</b><span>see the note and resubmit</span></div>}
      </div>

      <section className="panel">
        <h2>Submit an invoice</h2>
        <AdminForm action={submitInvoice.bind(null, id)} submit="Submit invoice" reset uploadTo={viewAs ? undefined : { bucket: INVOICE_BUCKET, prefix: `${id}/${user.id}` }}>
          <div className="grid2">
            <div><label>Invoice number</label><input name="invoice_number" type="text" required maxLength={60} placeholder="1528" /></div>
            <div><label>Invoice date</label><input name="invoice_date" type="date" required defaultValue={todayISO()} /></div>
            <div><label>Amount due</label><input name="amount" type="text" inputMode="decimal" required placeholder="1,515.00" /></div>
            <div><label>Company / payee</label><input name="vendor_name" type="text" maxLength={120} defaultValue={viewAs ? "" : profile.full_name} placeholder="Name the payment should be made out to" /></div>
          </div>
          <label>What it covers</label>
          <textarea name="description" maxLength={1000} style={{ minHeight: 70 }} placeholder="Structural — 1st submittal" />
          <label>Invoice file</label>
          <FileDrop name="file" multiple={false} required accept="application/pdf,image/*" label="Drop the invoice PDF here, or tap to choose" />
          <p className="note">One invoice per submission, for this project only. If the same invoice covers more than one project, submit it on each project with that project&rsquo;s share.</p>
        </AdminForm>
      </section>

      <section className="panel">
        <h2>Your invoices on this project</h2>
        <div className="rows">
          {list.length === 0 && <p className="note" style={{ margin: 0 }}>{viewAs ? "Preview: a vendor sees only their own invoices here." : "Nothing submitted yet."}</p>}
          {list.map((i) => {
            const st = invoiceStatus(i.status);
            return (
              <div className="row" key={i.id}>
                <div className="grow">
                  <div className="t">Invoice {i.invoice_number} · {money(i.amount)}</div>
                  <div className="d">
                    Dated {fdate(i.invoice_date)} · submitted {fdate(i.submitted_at)}
                    {i.status === "paid" && i.paid_date ? ` · paid ${fdate(i.paid_date)}${i.paid_note ? ` (${i.paid_note})` : ""}` : ""}
                    {i.description ? ` · ${i.description}` : ""}
                  </div>
                  {i.status !== "paid" && i.status_note && <div className="d"><strong>Note from TCB:</strong> {i.status_note}</div>}
                </div>
                <Pill kind={st[3]}>{st[2]}</Pill>
                {i.url && <a className="btn ghost sm" href={i.url} target="_blank" rel="noreferrer">View</a>}
                {i.status === "submitted" && <WithdrawButton projectId={id} invoiceId={i.id} />}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
