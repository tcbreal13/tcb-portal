import type { SupabaseClient } from "@supabase/supabase-js";

/** Vendor invoices on pre-development jobs. Vendors see their own; Tim sees all; clients see none. */
export type InvoiceStatus = "submitted" | "approved" | "paid" | "returned";
export const INVOICE_BUCKET = "vendor-invoices";

/** [status, label for Tim, label for the vendor, pill colour] */
export const INVOICE_STATUSES: [InvoiceStatus, string, string, "warn" | "info" | "good" | "crit"][] = [
  ["submitted", "Awaiting review", "Received — in review", "warn"],
  ["approved", "Approved — to pay", "Approved for payment", "info"],
  ["paid", "Paid", "Paid", "good"],
  ["returned", "Sent back", "Sent back — see note", "crit"],
];
export const invoiceStatus = (s: string) => INVOICE_STATUSES.find((x) => x[0] === s) ?? INVOICE_STATUSES[0];

export interface VendorInvoice {
  id: string; project_id: string; vendor_id: string | null; vendor_name: string;
  invoice_number: string; invoice_date: string; amount: number; description: string;
  storage_path: string | null; file_name: string;
  status: InvoiceStatus; status_note: string; paid_date: string | null; paid_note: string;
  reviewed_at: string | null; submitted_at: string;
  /** One-hour signed link to the file, when there is one. */
  url?: string;
}

/** Invoices on one job (RLS narrows it to the viewer's own unless they are a builder), newest first, with file links. */
export async function loadInvoices(supabase: SupabaseClient, projectId: string, onlyVendor?: string): Promise<VendorInvoice[]> {
  let q = supabase.from("vendor_invoices").select("*").eq("project_id", projectId).order("submitted_at", { ascending: false });
  if (onlyVendor) q = q.eq("vendor_id", onlyVendor);
  const { data } = await q;
  const list = (data ?? []) as VendorInvoice[];
  const paths = list.map((i) => i.storage_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(INVOICE_BUCKET).createSignedUrls(paths, 3600);
    const byPath = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path ?? "", s.signedUrl as string]));
    for (const i of list) if (i.storage_path) i.url = byPath.get(i.storage_path);
  }
  return list;
}

export const total = (list: VendorInvoice[]) => list.reduce((t, i) => t + Number(i.amount), 0);
/** Dollars and cents, as an invoice reads. */
export const money = (n: number | string) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** How many invoices on this job are waiting for Tim's review (builder nav badge). */
export async function invoicesToReview(supabase: SupabaseClient, projectId: string): Promise<number> {
  const { count } = await supabase.from("vendor_invoices").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("status", "submitted");
  return count ?? 0;
}
