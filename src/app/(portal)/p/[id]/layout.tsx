import { notFound } from "next/navigation";
import { canSign, canSubmitInvoices, firstAllowedPath, isPredevJob, TIERS, type Tier } from "@/lib/access";
import { startViewAs } from "../../view-as-actions";
import { SideNav, type NavItem } from "@/components/SideNav";
import { getJobRecord, getViewer, openSelections, pendingCos } from "@/lib/data";
import { myOpenTodos } from "@/lib/todos";
import { invoicesToReview } from "@/lib/invoices";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ profile, viewAs, supabase, user }, record] = await Promise.all([getViewer(), getJobRecord(id)]);
  if (!record) notFound();
  const base = `/p/${id}`;
  // To-do lists ride with Pre-development: same jobs, same people.
  const predev = record.access.includes("predev") && (record.project.project_types ?? []).includes("Pre-Development");
  // TCB also gets private "reply to this message" to-dos on any job, so the builder's own count is looked up everywhere.
  const isBuilder = profile.role === "builder" && !viewAs;
  const myTodos = (predev || isBuilder) && !viewAs ? await myOpenTodos(supabase, id, user.id) : 0;
  const showTodo = predev || (isBuilder && myTodos > 0);
  // Messages waiting on a reply from TCB (builder only).
  const toReply = isBuilder ? ((await supabase.from("message_drafts").select("message_id", { count: "exact", head: true }).eq("project_id", id).eq("state", "pending")).count ?? 0) : 0;
  // Vendor invoices: pre-development jobs only. Vendors, consultants and architects submit; Tim reviews; clients never see them.
  const predevJob = isPredevJob(record.project.project_types);
  const invoices = canSubmitInvoices(record.tier, record.project.project_types);
  const toReview = predevJob && profile.role === "builder" ? await invoicesToReview(supabase, id) : 0;

  // Jobs past pre-development: once mail has been filed on the job (tim@ / permits@), TCB gets the same tracker page. Builder only.
  let tracker = false, trackerPending = 0;
  if (isBuilder && !predev) {
    const [all, waiting] = await Promise.all([
      supabase.from("predev_activity").select("id", { count: "exact", head: true }).eq("project_id", id).neq("state", "rejected"),
      supabase.from("predev_activity").select("id", { count: "exact", head: true }).eq("project_id", id).eq("state", "pending"),
    ]);
    tracker = (all.count ?? 0) > 0; trackerPending = waiting.count ?? 0;
  }

  // Only the sections this viewer may see (builders see all). Messages are always on. "Ask Claude" is off for now.
  const can = (k: string) => record.access.includes(k);
  const client: NavItem[] = [
    can("overview") && { href: base, label: "Overview" },
    predev && { href: `${base}/predev`, label: "Pre-development" },
    tracker && { href: `${base}/predev`, label: "Tracker", count: trackerPending },
    showTodo && { href: `${base}/todo`, label: "To-do", count: myTodos },
    can("schedule") && { href: `${base}/schedule`, label: "Schedule" },
    can("logs") && { href: `${base}/logs`, label: "Daily logs & photos" },
    can("budget") && { href: `${base}/budget`, label: "Budget & billing" },
    can("insurance") && { href: `${base}/insurance`, label: "Insurance budget comparison" },
    can("changes") && { href: `${base}/changes`, label: "Change orders", count: pendingCos(record).length },
    can("selections") && { href: `${base}/selections`, label: "Selections", count: !canSign(record.tier) ? 0 : openSelections(record).length },
    can("documents") && { href: `${base}/docs`, label: "Documents" },
    invoices && { href: `${base}/invoices`, label: "Invoices" },
    { href: `${base}/messages`, label: "Messages", count: toReply },
  ].filter(Boolean) as NavItem[];
  const builder: NavItem[] | undefined = profile.role === "builder" ? [
    { href: `${base}/manage`, label: "Needs attention" },
    { href: `${base}/manage/updates`, label: "Weekly update" },
    { href: `${base}/manage/logs`, label: "Post a daily log" },
    { href: `${base}/manage/schedule`, label: "Schedule" },
    { href: `${base}/manage/budget`, label: "Budget & pay apps" },
    ...(predevJob ? [{ href: `${base}/manage/invoices`, label: "Vendor invoices", count: toReview }] : []),
    { href: `${base}/manage/insurance`, label: "Insurance comparison" },
    { href: `${base}/manage/changes`, label: "Change orders" },
    { href: `${base}/manage/selections`, label: "Selections" },
    { href: `${base}/manage/docs`, label: "Documents" },
    { href: `${base}/manage/people`, label: "Clients & access" },
    { href: `${base}/manage/settings`, label: "Job settings" },
  ] : undefined;

  return (
    <div className="shell">
      <div>
        <SideNav base={base} client={client} builder={builder} />
        {profile.role === "builder" && !viewAs && (
          <div className="viewas">
            <div className="grp">View as</div>
            {(Object.keys(TIERS) as Tier[]).map((t) => (
              <form key={t} action={startViewAs.bind(null, t, firstAllowedPath(base, TIERS[t].sections, canSubmitInvoices(t, record.project.project_types)))}>
                <button className="viewas-btn">{TIERS[t].label}</button>
              </form>
            ))}
          </div>
        )}
      </div>
      <main>{children}</main>
    </div>
  );
}
