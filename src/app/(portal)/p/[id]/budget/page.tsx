import { notFound } from "next/navigation";
import { requireSection, getViewer, approvedTotal, billedTotal, revisedContract } from "@/lib/data";
import { usd, signed, fdate, sum } from "@/lib/format";
import { Pill } from "@/components/Pill";
import { signPayAppDocs } from "@/lib/payapp-docs";
import { PayAppDocs } from "@/components/PayAppDocs";
import { groupBudget, hasBudgetGroups, groupTitle } from "@/lib/budget-groups";

export const metadata = { title: "Budget & billing" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default async function Budget({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, { supabase, profile }] = await Promise.all([requireSection(id, "budget"), getViewer()]);
  if (!r) notFound();
  const isBuilder = profile.role === "builder";
  const docs = await signPayAppDocs(supabase, r.payApps);
  const tb = sum(r.budget, (b) => b.budget), tl = billedTotal(r), revised = revisedContract(r);
  const groups = groupBudget(r.budget, r.payApps), split = hasBudgetGroups(groups);
  const invoiced = sum(r.payApps, (p) => p.amount), paid = sum(r.payApps.filter((p) => p.status === "paid"), (p) => p.amount);
  return (
    <>
      <div className="row nt">
        <div className="grow"><h1>Budget &amp; billing</h1><p className="sub">Contract amounts against what has been billed. Lien waivers from TCB and each subcontractor are attached to every pay application.</p></div>
        <div className="btns" style={{ gap: 6 }}>
          <a className="btn ghost sm" href={`/p/${id}/budget/budget.pdf`}>PDF</a>
          <a className="btn ghost sm" href={`/p/${id}/budget/budget.xlsx`}>Excel</a>
          <a className="btn ghost sm" href={`/p/${id}/budget/budget.csv`}>CSV</a>
        </div>
      </div>
      {r.project.budget_note && (
        <div className="panel" style={{ borderLeft: "4px solid var(--accent, #ffe30f)" }}>
          <div className="eyebrow">Scope basis</div>
          <p style={{ margin: "6px 0 0", maxWidth: "80ch", whiteSpace: "pre-wrap" }}>{r.project.budget_note}</p>
        </div>
      )}
      <div className="stats">
        <div className="stat"><span>{split ? "Original contract (combined)" : "Original contract"}</span><b>{usd(r.project.contract_amount)}</b></div>
        <div className="stat"><span>Approved change orders</span><b>{signed(approvedTotal(r))}</b></div>
        <div className="stat"><span>Revised contract</span><b>{usd(revised)}</b></div>
        <div className="stat"><span>Remaining to bill</span><b>{usd(revised - tl)}</b></div>
      </div>
      {groups.length === 0 && (
        <>
          <div className="panel scroll"><h2>Budget by category</h2><p className="note" style={{ margin: 0 }}>The budget breakdown will appear here once it&rsquo;s posted.</p></div>
          <div className="panel scroll"><h2>Pay applications</h2><p className="note" style={{ margin: 0 }}>No pay applications yet.</p></div>
        </>
      )}
      {groups.map((g) => (
        <div key={g.name || "budget"} style={{ display: "contents" }}>
          {split && (
            <div className="row" style={{ marginTop: 18, borderBottom: "2px solid var(--ink)", paddingBottom: 8, alignItems: "baseline" }}>
              <h2 className="grow" style={{ margin: 0 }}>{groupTitle(g)}</h2>
              <span className="num" style={{ color: "var(--muted)" }}>{usd(g.budget)} budget · {usd(g.billed)} billed · {usd(g.budget - g.billed)} remaining</span>
            </div>
          )}
          <div className="panel scroll">
            <h2>{split ? "Schedule of values" : "Budget by category"}</h2>
            {g.lines.length === 0 ? <p className="note" style={{ margin: 0 }}>The budget breakdown will appear here once it&rsquo;s posted.</p> : (
              <table>
                <thead><tr><th>Category</th><th className="r">Budget</th><th className="r">Billed</th><th className="r">Remaining</th><th></th><th className="r">Billed %</th></tr></thead>
                <tbody>
                  {g.lines.map((b) => {
                    const p = pct(Number(b.billed), Number(b.budget));
                    return (
                      <tr key={b.id}>
                        <td>{b.category}</td><td className="r num">{usd(b.budget)}</td><td className="r num">{usd(b.billed)}</td><td className="r num">{usd(Number(b.budget) - Number(b.billed))}</td>
                        <td style={{ paddingLeft: 14 }}><div className="bar"><i style={{ width: `${Math.min(p, 100)}%` }} /></div></td><td className="r num">{p}%</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot><tr><td>{split ? `Total — ${groupTitle(g)}` : "Total"}</td><td className="r num">{usd(g.budget)}</td><td className="r num">{usd(g.billed)}</td><td className="r num">{usd(g.budget - g.billed)}</td><td></td><td className="r num">{pct(g.billed, g.budget)}%</td></tr></tfoot>
              </table>
            )}
          </div>
          <div className="panel scroll">
            <h2>{split ? "Billing" : "Pay applications"}</h2>
            {g.payApps.length === 0 ? <p className="note" style={{ margin: 0 }}>No pay applications yet.</p> : (
              <table>
                <thead><tr><th>No.</th><th>Period</th><th className="r">Amount</th><th>Status</th><th>Documents</th></tr></thead>
                <tbody>
                  {g.payApps.map((p) => {
                    const links = docs.get(p.id) ?? [];
                    return (
                      <tr key={p.id}>
                        <td className="num">#{p.number}</td>
                        <td>Period ending {fdate(p.period_ending)}{p.waiver_note && <div className="d" style={{ fontSize: 12.5, color: "var(--muted)" }}>{p.waiver_note}</div>}</td>
                        <td className="r num">{usd(p.amount)}</td>
                        <td>{p.status === "paid" ? <Pill kind="good">Paid{p.status_date ? ` ${fdate(p.status_date, { month: "short", day: "numeric" })}` : ""}</Pill> : <Pill kind="warn">Due{p.status_date ? ` ${fdate(p.status_date, { month: "short", day: "numeric" })}` : ""}</Pill>}</td>
                        <td style={{ paddingLeft: 14 }}>
                          <PayAppDocs number={p.number} links={links} manageHref={isBuilder ? `/p/${id}/manage/budget#pa-${p.number}` : undefined} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr><td colSpan={2}>{split ? `Total invoiced — ${groupTitle(g)}` : "Total invoiced"}</td><td className="r num">{usd(g.invoiced)}</td><td colSpan={2}>{usd(g.paid)} paid · {usd(g.invoiced - g.paid)} outstanding</td></tr>
                </tfoot>
              </table>
            )}
          </div>
        </div>
      ))}
      {split && (
        <div className="panel scroll">
          <h2>Combined</h2>
          <table>
            <thead><tr><th></th><th className="r">Budget</th><th className="r">Billed</th><th className="r">Remaining</th><th className="r">Billed %</th><th className="r">Invoiced</th><th className="r">Outstanding</th></tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.name || "budget"}><td>{groupTitle(g)}</td><td className="r num">{usd(g.budget)}</td><td className="r num">{usd(g.billed)}</td><td className="r num">{usd(g.budget - g.billed)}</td><td className="r num">{pct(g.billed, g.budget)}%</td><td className="r num">{usd(g.invoiced)}</td><td className="r num">{usd(g.invoiced - g.paid)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td className="r num">{usd(tb)}</td><td className="r num">{usd(tl)}</td><td className="r num">{usd(tb - tl)}</td><td className="r num">{pct(tl, tb)}%</td><td className="r num">{usd(invoiced)}</td><td className="r num">{usd(invoiced - paid)}</td></tr></tfoot>
          </table>
        </div>
      )}
    </>
  );
}
