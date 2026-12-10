import { notFound } from "next/navigation";
import { requireBuilder } from "@/lib/builder";
import { getJobRecord } from "@/lib/data";
import { isPredevJob } from "@/lib/access";
import { fdate, todayISO } from "@/lib/format";
import { Pill } from "@/components/Pill";
import { AdminForm, DeleteButton } from "@/components/AdminForm";
import { FileDrop } from "@/components/FileDrop";
import { INVOICE_BUCKET, INVOICE_STATUSES, invoiceStatus, loadInvoices, money, total, type VendorInvoice } from "@/lib/invoices";
import { deleteInvoice, logInvoice, setInvoiceStatus } from "../../invoices/actions";

export const metadata = { title: "Vendor invoices" };

/** Tim's side: every invoice submitted on this pre-development job, grouped by where it stands. */
export default async function ManageInvoices({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireBuilder();
  const { id } = await params;
  const r = await getJobRecord(id);
  if (!r || !isPredevJob(r.project.project_types)) notFound();
  const list = await loadInvoices(supabase, id);
  const by = (s: string) => list.filter((i) => i.status === s);
  const review = by("submitted"), approved = by("approved"), paid = by("paid");
  const today = todayISO();
  const age = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso.length === 10 ? iso + "T00:00:00" : iso).getTime()) / 86400000));

  return (
    <>
      <div>
        <h1>Vendor invoices</h1>
        <p className="sub">What consultants, architects and vendors have submitted on {r.project.name}. Each of them sees only their own; the client sees none of this. Vendors are emailed when you approve, pay or send one back.</p>
      </div>

      <div className="stats">
        <div className="stat"><span>Awaiting your review</span><b>{money(total(review))}</b><span>{review.length} invoice{review.length === 1 ? "" : "s"}</span></div>
        <div className="stat"><span>Approved, unpaid</span><b>{money(total(approved))}</b><span>{approved.length} invoice{approved.length === 1 ? "" : "s"}</span></div>
        <div className="stat"><span>Open to pay</span><b>{money(total(review) + total(approved))}</b><span>review + approved</span></div>
        <div className="stat"><span>Paid</span><b>{money(total(paid))}</b><span>{paid.length} invoice{paid.length === 1 ? "" : "s"}</span></div>
      </div>

      {INVOICE_STATUSES.map(([key, label]) => {
        const rows = by(key);
        if (!rows.length && key !== "submitted") return null;
        return (
          <section className="panel" key={key}>
            <h2>{label}{rows.length ? ` (${rows.length})` : ""}</h2>
            <div className="rows">
              {rows.length === 0 && <p className="note" style={{ margin: 0 }}>Nothing waiting on you.</p>}
              {rows.map((i) => <Row key={i.id} id={id} i={i} today={today} age={age} />)}
            </div>
          </section>
        );
      })}

      <section className="panel">
        <h2>Log an invoice that came by email</h2>
        <p className="note" style={{ marginTop: 0 }}>For a vendor who isn&rsquo;t on the portal yet. It joins the same list so every payable on the job is in one place. To have them submit their own, invite them under Clients &amp; access with the Vendor role.</p>
        <AdminForm action={logInvoice.bind(null, id)} submit="Log invoice" reset uploadTo={{ bucket: INVOICE_BUCKET, prefix: `${id}/builder` }}>
          <div className="grid2">
            <div><label>From (vendor)</label><input name="vendor_name" type="text" required maxLength={120} /></div>
            <div><label>Invoice number</label><input name="invoice_number" type="text" required maxLength={60} /></div>
            <div><label>Invoice date</label><input name="invoice_date" type="date" defaultValue={today} /></div>
            <div><label>Amount</label><input name="amount" type="text" inputMode="decimal" required /></div>
          </div>
          <label>What it covers</label>
          <input name="description" type="text" maxLength={1000} />
          <label>Invoice file (optional)</label>
          <FileDrop name="file" multiple={false} accept="application/pdf,image/*" label="Drop the invoice PDF here, or tap to choose" />
        </AdminForm>
      </section>
    </>
  );
}

function Row({ id, i, today, age }: { id: string; i: VendorInvoice; today: string; age: (iso: string) => number }) {
  const st = invoiceStatus(i.status);
  const open = i.status === "submitted" || i.status === "approved";
  const set = (to: VendorInvoice["status"]) => setInvoiceStatus.bind(null, id, i.id, to);
  return (
    <div className="row" style={{ flexWrap: "wrap" }}>
      <div className="grow">
        <div className="t">{i.vendor_name || "Unnamed vendor"} · Invoice {i.invoice_number} · {money(i.amount)}</div>
        <div className="d">
          Dated {fdate(i.invoice_date)}{open ? ` · ${age(i.invoice_date)} days old` : ""} · {i.vendor_id ? "submitted" : "logged by you"} {fdate(i.submitted_at)}
          {i.status === "paid" && i.paid_date ? ` · paid ${fdate(i.paid_date)}${i.paid_note ? ` (${i.paid_note})` : ""}` : ""}
        </div>
        {i.description && <div className="d">{i.description}</div>}
        {i.status !== "paid" && i.status_note && <div className="d"><strong>Your note:</strong> {i.status_note}</div>}
        <details style={{ marginTop: 6 }}>
          <summary className="linkbtn" style={{ listStyle: "none" }}>{open ? "Approve, pay or send back" : "Change"}</summary>
          {i.status === "submitted" && (
            <AdminForm action={set("approved")} submit="Approve for payment">
              <label>Note to the vendor (optional)</label><input name="note" type="text" maxLength={500} />
            </AdminForm>
          )}
          {open && (
            <AdminForm action={set("paid")} submit="Mark paid">
              <div className="grid2">
                <div><label>Paid on</label><input name="paid_date" type="date" defaultValue={today} /></div>
                <div><label>How (cheque no., Zelle, wire)</label><input name="note" type="text" maxLength={500} /></div>
              </div>
            </AdminForm>
          )}
          {open && (
            <AdminForm action={set("returned")} submit="Send back to vendor">
              <label>What needs fixing</label><input name="note" type="text" required maxLength={500} placeholder="Wrong project address on the invoice" />
            </AdminForm>
          )}
          {!open && <AdminForm action={set("submitted")} submit="Reopen for review"><input type="hidden" name="note" value="" /></AdminForm>}
        </details>
      </div>
      <Pill kind={st[3]}>{st[1]}</Pill>
      {i.url && <a className="btn ghost sm" href={i.url} target="_blank" rel="noreferrer">View</a>}
      <DeleteButton onDelete={deleteInvoice.bind(null, id, i.id)} label="Delete" />
    </div>
  );
}
