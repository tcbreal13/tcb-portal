import type { BudgetLine, PayApp } from "@/lib/types";

/** One separate budget within a job: its schedule of values and its own billing. */
export interface BudgetGroup { name: string; lines: BudgetLine[]; payApps: PayApp[]; budget: number; billed: number; invoiced: number; paid: number }

const key = (s: string | null | undefined) => (s ?? "").trim();

/** Splits a job's budget lines and pay applications into separate budgets by budget_group,
 *  keeping their order. A job with no groups comes back as one unnamed budget. */
export function groupBudget(lines: BudgetLine[], payApps: PayApp[] = []): BudgetGroup[] {
  const groups: BudgetGroup[] = [];
  const get = (name: string) => {
    let g = groups.find((x) => x.name === name);
    if (!g) { g = { name, lines: [], payApps: [], budget: 0, billed: 0, invoiced: 0, paid: 0 }; groups.push(g); }
    return g;
  };
  for (const l of lines) { const g = get(key(l.budget_group)); g.lines.push(l); g.budget += Number(l.budget); g.billed += Number(l.billed); }
  for (const p of payApps) { const g = get(key(p.budget_group)); g.payApps.push(p); g.invoiced += Number(p.amount); if (p.status === "paid") g.paid += Number(p.amount); }
  return groups;
}
export const hasBudgetGroups = (groups: BudgetGroup[]) => groups.some((g) => g.name !== "");
export const groupTitle = (g: BudgetGroup) => g.name || "Other";
export function budgetGroupNames(lines: BudgetLine[], payApps: PayApp[]): string[] {
  return [...new Set([...lines, ...payApps].map((x) => key(x.budget_group)).filter(Boolean))];
}
