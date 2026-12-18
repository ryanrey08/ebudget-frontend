/**
 * Client-side roll-ups of allotments for the Allotments page: the stat cards,
 * the status tabs, the releases-by-month and by-class charts. The backend list
 * only totals `amount`, so the page reads every matching allotment once (see
 * getAllotmentRecordTotals) and sums here.
 */
import type { AllotmentRegistryCode } from "@/features/master-data/types";
import { pesos } from "@/types/backend";
import type { AllotmentRecord, AllotmentRecordStatus } from "../types/records";

export interface AllotmentMonthTotal {
  /** 0 = January. */
  month: number;
  allotted: number;
  released: number;
  unreleased: number;
}

export interface AllotmentRecordTotals {
  count: number;
  amount: number;
  released: number;
  pending: number;
  /** Allotment amount not yet released (pending included). */
  unreleased: number;
  byStatus: Partial<Record<AllotmentRecordStatus, number>>;
  /** Allotments with a tranche awaiting approval. */
  forApproval: number;
  byMonth: AllotmentMonthTotal[];
  byClass: { registry: AllotmentRegistryCode; amount: number; count: number }[];
  /** Every matching allotment, for the client-side filters and the export. */
  records: AllotmentRecord[];
}

/** Released and pending of one allotment, from its figures or else its tranches. */
export function recordAmounts(a: AllotmentRecord) {
  const sum = (status: string) => (a.releases ?? []).filter((r) => r.status === status).reduce((t, r) => t + pesos(r.amount), 0);
  const amount = pesos(a.amount);
  const released = a.released_amount !== undefined ? pesos(a.released_amount) : sum("released");
  const pending = a.pending_amount !== undefined ? pesos(a.pending_amount) : sum("pending");
  return { amount, released, pending, balance: Math.max(amount - released, 0) };
}

export function summarizeAllotments(records: AllotmentRecord[]): AllotmentRecordTotals {
  const months: AllotmentMonthTotal[] = Array.from({ length: 12 }, (_, month) => ({ month, allotted: 0, released: 0, unreleased: 0 }));
  const classes = new Map<AllotmentRegistryCode, { registry: AllotmentRegistryCode; amount: number; count: number }>();
  const byStatus: AllotmentRecordTotals["byStatus"] = {};
  let amount = 0;
  let released = 0;
  let pending = 0;
  let forApproval = 0;
  for (const a of records) {
    byStatus[a.status] = (byStatus[a.status] ?? 0) + 1;
    if (a.status === "cancelled") continue;
    const x = recordAmounts(a);
    amount += x.amount;
    released += x.released;
    pending += x.pending;
    if (x.pending > 0) forApproval += 1;
    for (const r of a.releases ?? []) {
      if (r.status === "cancelled" || r.status === "rejected") continue;
      const m = Number(r.release_date.slice(5, 7)) - 1;
      if (!(m >= 0 && m < 12)) continue;
      months[m].allotted += pesos(r.amount);
      if (r.status === "released") months[m].released += pesos(r.amount);
    }
    const reg = a.appropriation?.allotment_class?.registry_code;
    if (reg) {
      const g = classes.get(reg) ?? { registry: reg, amount: 0, count: 0 };
      g.amount += x.amount;
      g.count += 1;
      classes.set(reg, g);
    }
  }
  for (const m of months) m.unreleased = Math.max(m.allotted - m.released, 0);
  return {
    count: records.length,
    amount,
    released,
    pending,
    unreleased: Math.max(amount - released, 0),
    byStatus,
    forApproval,
    byMonth: months,
    byClass: [...classes.values()].sort((a, b) => b.amount - a.amount),
    records,
  };
}

/** The latest tranche that isn't cancelled, e.g. "2nd". */
export function latestTranche(a: AllotmentRecord): string {
  const live = (a.releases ?? []).filter((r) => r.status !== "cancelled");
  const last = live[live.length - 1];
  return last ? last.tranche_label.replace(/\s*tranche$/i, "") : "—";
}
