export type Role = "client" | "builder";

export interface Profile { id: string; full_name: string; role: Role }

export interface Project {
  id: string; name: string; address: string; client_names: string; description: string;
  current_phase: string; schedule_status: string; schedule_note: string;
  contract_amount: number; target_completion: string | null; archived: boolean; project_types: string[]; budget_note: string;
}
export interface Phase { id: string; project_id: string; name: string; start_date: string; end_date: string; percent_complete: number; sort_order: number }
export type TaskStatus = "planned" | "in_progress" | "complete";
export interface ScheduleTask {
  id: string; project_id: string; phase_id: string | null; title: string; start_date: string; end_date: string; duration_days: number;
  assigned_to: string; cost_code: string; predecessors: string; predecessor_type: string; lag_days: string;
  show_client: boolean; status: TaskStatus; notes: string; sort_order: number;
}
export interface LookaheadItem { id: string; item_date: string; body: string }
export interface DailyLog { id: string; log_date: string; weather: string; crew: string; note: string; photos: LogPhoto[] }
export interface MeetingNote { id: string; meeting_date: string; meeting_time: string; duration: string; title: string; summary: string; action_items: { title: string; who?: string }[]; source: string; source_url: string }
export interface LogPhoto { id: string; log_id: string; storage_path: string; caption: string; url?: string }
export interface BudgetLine { id: string; category: string; budget: number; billed: number; sort_order: number }
export interface PayApp {
  id: string; number: number; period_ending: string; amount: number; status: "due" | "paid"; status_date: string | null; waiver_note: string;
  invoice_path: string | null; payapp_path: string | null; conditional_waiver_path: string | null; unconditional_waiver_path: string | null;
}
export const PAYAPP_DOCS = [
  ["invoice_path", "Pay app package", "invoice"],          // invoice + G702/G703 + conditional waiver, one PDF
  ["unconditional_waiver_path", "Unconditional waiver", "unconditional"],
] as const;
export type PayAppDocKey = (typeof PAYAPP_DOCS)[number][0];
export interface ChangeOrder { id: string; code: string; title: string; amount: number; description: string; status: "pending" | "approved" | "declined"; sent_date: string; decided_date: string | null; signed_name: string | null; paid_date: string | null }
export interface SelectionOption { id: string; selection_id: string; name: string; price_delta: number; sort_order: number }
export interface Selection { id: string; item: string; needed_by: string | null; chosen_option_id: string | null; chosen_at: string | null; signed_name: string | null; options: SelectionOption[] }
export interface Doc { id: string; title: string; category: string; doc_date: string; storage_path: string; uploaded_by: string | null }
export interface Message { id: string; sender_id: string; body: string; created_at: string; sender_name: string }
export interface Update { id: string; update_date: string; body: string }

export interface MoneyLine { label: string; amount: number }
export interface InsuranceClaim {
  project_id: string; carrier: string; claim_number: string; date_of_loss: string | null; estimate_date: string | null; estimate_by: string;
  settlement_date: string | null; carrier_label: string; tcb_label: string; intro: string; left_out: string; limits: MoneyLine[]; settlement: MoneyLine[]; notes: string;
  /** Scope-not-carried tiers: overhead and fee applied to tiers 1–3 (fractions, e.g. 0.10), label overrides per tier, and a note shown above the tiers. */
  tier_overhead: number; tier_fee: number; tier_labels: Partial<Record<"tier1" | "tier2" | "tier3" | "tier4", string>>; tier_intro: string;
}
export type InsuranceSection = "trade" | "addon" | "gap" | "tier1" | "tier2" | "tier3" | "tier4";
export interface InsuranceLine { id: string; section: InsuranceSection; category: string; carrier_amount: number; tcb_amount: number; note: string; sort_order: number }

export interface JobRecord {
  project: Project;
  phases: Phase[];
  tasks: ScheduleTask[];
  lookahead: LookaheadItem[];
  logs: DailyLog[];
  budget: BudgetLine[];
  payApps: PayApp[];
  changeOrders: ChangeOrder[];
  /** Carrier estimate vs. TCB budget. Null when no claim record exists on the job. */
  insurance: InsuranceClaim | null;
  insuranceLines: InsuranceLine[];
  selections: Selection[];
  docs: Doc[];
  messages: Message[];
  updates: Update[];
  members: number;
  viewerId: string;
  /** Sections this viewer may see on this job (builders: all). */
  access: string[];
  /** "builder", "client" or "architect". Only builders and clients sign selections. */
  tier: string;
}
