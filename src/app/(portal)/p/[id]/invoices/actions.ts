"use server";

import { revalidatePath } from "next/cache";
import { getJobRecord, getViewer } from "@/lib/data";
import { requireBuilder, str, num, dateOrNull } from "@/lib/builder";
import { canSubmitInvoices, isPredevJob } from "@/lib/access";
import { uploadedFiles, uploadFailures } from "@/lib/uploads";
import { todayISO } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailInvoiceSubmitted, emailInvoiceStatus } from "@/lib/email";
import { INVOICE_BUCKET, money, type InvoiceStatus } from "@/lib/invoices";

type R = { error?: string; ok?: string } | null;
const PREVIEW = { error: "You're previewing — nothing is saved. Exit preview to make changes." };
const bust = (id: string) => revalidatePath(`/p/${id}`, "layout");
const dupe = (msg: string) => /vendor_invoices_no_dupes|duplicate key/i.test(msg);

/** A vendor, consultant or architect submits one invoice against this job. The file is already in storage (browser → Storage). */
export async function submitInvoice(projectId: string, _p: R, f: FormData): Promise<R> {
  const { supabase, user, profile, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  const r = await getJobRecord(projectId);
  if (!r || !canSubmitInvoices(r.tier, r.project.project_types)) return { error: "Invoices can't be submitted on this project." };

  const files = uploadedFiles(f, "file", `${projectId}/${user.id}/`);
  const failed = uploadFailures(f);
  const drop = () => (files.length ? supabase.storage.from(INVOICE_BUCKET).remove(files.map((x) => x.path)) : Promise.resolve());
  if (failed.length) { await drop(); return { error: `The file didn't upload: ${failed.join(", ")}` }; }
  if (files.length !== 1) { await drop(); return { error: "Attach the invoice as one file (PDF or photo)." }; }

  const invoice_number = str(f, "invoice_number").slice(0, 60);
  const amount = Math.round(num(f, "amount") * 100) / 100;
  const invoice_date = dateOrNull(f, "invoice_date") ?? todayISO();
  if (!invoice_number) { await drop(); return { error: "Enter your invoice number." }; }
  if (!(amount > 0)) { await drop(); return { error: "Enter the invoice amount." }; }
  const vendor_name = str(f, "vendor_name").slice(0, 120) || profile.full_name;

  const { error } = await supabase.from("vendor_invoices").insert({
    project_id: projectId, vendor_id: user.id, submitted_by: user.id, vendor_name, invoice_number, invoice_date, amount,
    description: str(f, "description").slice(0, 1000), storage_path: files[0].path, file_name: files[0].name, status: "submitted",
  });
  if (error) {
    await drop();
    return { error: dupe(error.message) ? `Invoice ${invoice_number} is already on this project. If it was sent back, withdraw or ask Tim to remove the old one first.` : error.message };
  }
  bust(projectId);
  await emailInvoiceSubmitted({ vendorName: vendor_name, vendorEmail: user.email, projectId, projectName: r.project.name, invoiceNumber: invoice_number, amountLabel: money(amount), invoiceDate: invoice_date })
    .catch((e) => console.error("invoice email failed", e));
  return { ok: `Invoice ${invoice_number} for ${money(amount)} submitted. You'll get an email when it's approved and when it's paid.` };
}

/** A vendor takes back an invoice that hasn't been reviewed yet. */
export async function withdrawInvoice(projectId: string, invoiceId: string): Promise<{ error?: string }> {
  const { supabase, user, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  const { data } = await supabase.from("vendor_invoices").select("storage_path, vendor_id, status").eq("id", invoiceId).eq("project_id", projectId).maybeSingle();
  if (!data || data.vendor_id !== user.id || data.status !== "submitted") return { error: "Only an invoice still in review can be withdrawn." };
  const { error } = await supabase.from("vendor_invoices").delete().eq("id", invoiceId);
  if (error) return { error: error.message };
  if (data.storage_path) await supabase.storage.from(INVOICE_BUCKET).remove([data.storage_path]);
  bust(projectId);
  return {};
}

/* ---------------- Tim ---------------- */

/** Tim logs an invoice that reached him by email, so every payable on the job is in one list. */
export async function logInvoice(projectId: string, _p: R, f: FormData): Promise<R> {
  const { supabase, user, viewAs } = await requireBuilder();
  if (viewAs) return PREVIEW;
  const { data: job } = await supabase.from("projects").select("project_types").eq("id", projectId).maybeSingle();
  if (!job || !isPredevJob(job.project_types)) return { error: "Vendor invoices are only on pre-development projects." };
  const files = uploadedFiles(f, "file", `${projectId}/builder/`);
  const failed = uploadFailures(f);
  if (failed.length) return { error: `The file didn't upload: ${failed.join(", ")}` };
  const vendor_name = str(f, "vendor_name").slice(0, 120);
  const invoice_number = str(f, "invoice_number").slice(0, 60);
  const amount = Math.round(num(f, "amount") * 100) / 100;
  if (!vendor_name) return { error: "Who is the invoice from?" };
  if (!invoice_number) return { error: "Enter the invoice number." };
  if (!(amount > 0)) return { error: "Enter the amount." };
  const { error } = await supabase.from("vendor_invoices").insert({
    project_id: projectId, vendor_id: null, submitted_by: user.id, vendor_name, invoice_number, amount,
    invoice_date: dateOrNull(f, "invoice_date") ?? todayISO(), description: str(f, "description").slice(0, 1000),
    storage_path: files[0]?.path ?? null, file_name: files[0]?.name ?? "", status: "submitted",
  });
  bust(projectId);
  if (error) return { error: dupe(error.message) ? `${vendor_name} invoice ${invoice_number} is already on this project.` : error.message };
  return { ok: `Logged ${vendor_name} ${invoice_number} for ${money(amount)}.` };
}

/** Tim moves an invoice: approve, mark paid, send back to the vendor, or reopen. The vendor is emailed when they have a login. */
export async function setInvoiceStatus(projectId: string, invoiceId: string, to: InvoiceStatus, _p: R, f: FormData): Promise<R> {
  const { supabase, user, viewAs } = await requireBuilder();
  if (viewAs) return PREVIEW;
  const note = str(f, "note").slice(0, 500);
  if (to === "returned" && !note) return { error: "Say what needs fixing so the vendor can resubmit." };
  const patch: Record<string, unknown> = { status: to, reviewed_by: user.id, reviewed_at: new Date().toISOString() };
  if (to === "paid") { patch.paid_date = dateOrNull(f, "paid_date") ?? todayISO(); patch.paid_note = note; }
  else { patch.paid_date = null; patch.paid_note = ""; patch.status_note = to === "submitted" ? "" : note; }
  const { data: inv, error } = await supabase.from("vendor_invoices").update(patch).eq("id", invoiceId).eq("project_id", projectId).select("*").maybeSingle();
  bust(projectId);
  if (error || !inv) return { error: error?.message ?? "Invoice not found." };
  if (to === "submitted" || !inv.vendor_id) return { ok: "Saved." };

  try {
    const admin = createAdminClient();
    const [{ data: u }, { data: job }] = await Promise.all([
      admin.auth.admin.getUserById(inv.vendor_id),
      supabase.from("projects").select("name").eq("id", projectId).maybeSingle(),
    ]);
    const email = u?.user?.email;
    if (!email) return { ok: "Saved. No email address on file, so the vendor wasn't notified." };
    const sent = await emailInvoiceStatus({ to: email, vendorName: inv.vendor_name, projectId, projectName: job?.name ?? "your project", invoiceNumber: inv.invoice_number, amountLabel: money(inv.amount), status: to, note, paidDate: inv.paid_date });
    return { ok: sent ? `Saved and emailed to ${inv.vendor_name || "the vendor"}.` : "Saved. The email could not be sent." };
  } catch (e) {
    console.error("invoice status email failed", e);
    return { ok: "Saved. The email could not be sent." };
  }
}

export async function deleteInvoice(projectId: string, invoiceId: string) {
  const { supabase, viewAs } = await requireBuilder();
  if (viewAs) return;
  const { data } = await supabase.from("vendor_invoices").select("storage_path").eq("id", invoiceId).eq("project_id", projectId).maybeSingle();
  await supabase.from("vendor_invoices").delete().eq("id", invoiceId).eq("project_id", projectId);
  if (data?.storage_path) await supabase.storage.from(INVOICE_BUCKET).remove([data.storage_path]);
  bust(projectId);
}
