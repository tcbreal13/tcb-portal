import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailChangeOrderReady } from "@/lib/email";
import { usd } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/cron/change-order-notices — run once a day by Vercel Cron (see vercel.json).
 * Emails the client(s) on a job that a change order is ready to review, for pending change orders whose notify_on
 * day has arrived. Only change orders with notify_on set are ever emailed, and each one only once
 * (client_notified_at), so it is safe to call more than once.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let admin;
  try { admin = createAdminClient(); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // YYYY-MM-DD in LA
  const { data, error } = await admin.from("change_orders")
    .select("id, project_id, code, title, amount, projects(name, archived)")
    .eq("status", "pending").not("notify_on", "is", null).lte("notify_on", today).is("client_notified_at", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let sent = 0, skipped = 0;
  for (const co of data ?? []) {
    const pj = (Array.isArray(co.projects) ? co.projects[0] : co.projects) as { name: string; archived: boolean } | null;
    if (!pj || pj.archived) { skipped++; continue; }
    const { data: members } = await admin.from("project_members").select("user_id, profiles(full_name, role)").eq("project_id", co.project_id).eq("member_role", "client");
    let ok = false;
    for (const m of members ?? []) {
      const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { full_name: string | null; role: string } | null;
      if (p?.role === "builder") continue;
      const { data: u } = await admin.auth.admin.getUserById(m.user_id);
      const to = u?.user?.email;
      if (!to) continue;
      if (await emailChangeOrderReady({ to, name: p?.full_name ?? "", projectId: co.project_id, projectName: pj.name, code: co.code, title: co.title, amountLabel: usd(co.amount) })) ok = true;
    }
    if (!ok) { skipped++; continue; }
    sent++;
    await admin.from("change_orders").update({ client_notified_at: new Date().toISOString() }).eq("id", co.id);
  }
  return NextResponse.json({ ok: true, sent, skipped });
}
