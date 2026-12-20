import { pesos } from "@/types/backend";
import type { ObligationRecord, ObligationRecordStatus } from "../types/records";

/** Everything matching the list filters, summed in the browser (tabs, charts, export). */
export interface ObligationTotals {
  count: number;
  /** Sum of every obligation, whatever its status (like the list's meta.total_amount). */
  amount: number;
  byStatus: Record<ObligationRecordStatus, { count: number; amount: number }>;
  /** Obligation date month (0–11): obligated and pending amounts. */
  byMonth: { month: number; obligated: number; pending: number; count: number }[];
  records: ObligationRecord[];
}

export const obligationAmount = (o: Pick<ObligationRecord, "total_amount">) => pesos(o.total_amount);

/** Pending and obligated obligations hold money; drafts, rejected and cancelled ones don't. */
export const holdsMoney = (o: Pick<ObligationRecord, "status">) => o.status === "pending" || o.status === "obligated";

export function summarizeObligations(records: ObligationRecord[]): ObligationTotals {
  const byStatus = Object.fromEntries(
    (["draft", "pending", "rejected", "obligated", "cancelled"] as const).map((s) => [s, { count: 0, amount: 0 }]),
  ) as ObligationTotals["byStatus"];
  const byMonth = Array.from({ length: 12 }, (_, month) => ({ month, obligated: 0, pending: 0, count: 0 }));
  let amount = 0;
  for (const o of records) {
    const a = obligationAmount(o);
    amount += a;
    byStatus[o.status].count += 1;
    byStatus[o.status].amount += a;
    const month = Number(o.obligation_date.slice(5, 7)) - 1;
    if (month >= 0 && month < 12 && holdsMoney(o)) {
      byMonth[month].count += 1;
      if (o.status === "obligated") byMonth[month].obligated += a;
      else byMonth[month].pending += a;
    }
  }
  return { count: records.length, amount, byStatus, byMonth, records };
}
