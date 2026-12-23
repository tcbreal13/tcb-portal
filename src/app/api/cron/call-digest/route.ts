import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailCallDigest, type DigestLine } from "@/lib/email";
import { callerLabel, groupItems, jobName, laDate, laWhen, loadOpenItems, processCall, type OpenItem } from "@/lib/calls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SEND_HOUR = 17; // 5 PM in Los Angeles

/**
 * GET /api/cron/call-digest — emails the builder everything still open from phone calls, weekdays at 5 PM.
 * Vercel's clock is UTC, so vercel.json runs this at both 00:00 and 01:00 UTC (5 PM in summer and in winter);
 * the run that isn't 5 PM in Los Angeles does nothing. call_digests makes sure a day is only sent once.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  const hour = Number(now.toLocaleString("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Los_Angeles" }));
  if (hour !== SEND_HOUR) return NextResponse.json({ ok: true, skipped: "not 5 PM in Los Angeles" });

  try {
    const admin = createAdminClient();
    // Any call whose reading was cut off gets another try first, so it can't go missing.
    const { data: stuck } = await admin.from("calls").select("id").eq("status", "new").lt("received_at", new Date(now.getTime() - 10 * 60000).toISOString()).limit(5);
    await Promise.all((stuck ?? []).map((c) => processCall(admin, c.id)));

    const { data: last } = await admin.from("call_digests").select("sent_at").order("digest_date", { ascending: false }).limit(1).maybeSingle();
    const since = last?.sent_at ?? new Date(now.getTime() - 86400000).toISOString();
    const [items, { count }] = await Promise.all([
      loadOpenItems(admin),
      admin.from("calls").select("id", { count: "exact", head: true }).is("same_call_as", null).gt("received_at", since),
    ]);
    if (!items.length && !count) return NextResponse.json({ ok: true, skipped: "nothing to report" });

    const today = laDate(now);
    const { error } = await admin.from("call_digests").insert({ digest_date: today, sent_at: now.toISOString() });
    if (error?.code === "23505") return NextResponse.json({ ok: true, skipped: "already sent today" });
    if (error) throw new Error(error.message);

    const line = (i: OpenItem): DigestLine => ({ title: i.title, caller: callerLabel(i.call), phone: i.call?.caller_phone ?? "", job: jobName(i.call), whenLabel: laWhen(i.call?.received_at ?? i.created_at), due: i.due_date });
    const g = groupItems(items);
    const sent = await emailCallDigest({
      dayLabel: now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "America/Los_Angeles" }),
      newCalls: count ?? 0, urgent: g.urgent.map(line), callbacks: g.callbacks.map(line), todos: g.todos.map(line),
    });
    if (!sent) { await admin.from("call_digests").delete().eq("digest_date", today); return NextResponse.json({ error: "Email not sent" }, { status: 502 }); }
    return NextResponse.json({ ok: true, sent: true });
  } catch (e) {
    console.error("call digest failed", e);
    return NextResponse.json({ error: "Call digest failed" }, { status: 500 });
  }
}
