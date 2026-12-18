/**
 * Client-side roll-ups of appropriation lines for the Appropriations page:
 * the stat cards, the type tabs and the summaries by allotment class and fund
 * source. The backend list only totals `amount`, so the page reads every
 * matching line once (see getAppropriationLineTotals) and sums here.
 */
import type { BadgeTone } from "@/components/ui/Badge";
import type { AllotmentRegistryCode } from "@/features/master-data/types";
import { pesos } from "@/types/backend";
import type { AppropriationLine, AppropriationType } from "../types/lines";

export interface LineGroupTotal {
  id: number;
  code: string;
  description: string;
  count: number;
  amount: number;
}

export interface AppropriationLineTotals {
  count: number;
  amount: number;
  /** Sum of what the lines' allotments have released. */
  released: number;
  byType: Partial<Record<AppropriationType, { count: number; amount: number }>>;
  byClass: LineGroupTotal[];
  byFund: LineGroupTotal[];
  /** Every matching line, for the export. */
  lines: AppropriationLine[];
}

function addTo(groups: Map<number, LineGroupTotal>, ref: { id: number; code: string; description: string } | undefined, amount: number) {
  if (!ref) return;
  const g = groups.get(ref.id) ?? { id: ref.id, code: ref.code, description: ref.description, count: 0, amount: 0 };
  g.count += 1;
  g.amount += amount;
  groups.set(ref.id, g);
}

export function summarizeLines(lines: AppropriationLine[]): AppropriationLineTotals {
  const byClass = new Map<number, LineGroupTotal>();
  const byFund = new Map<number, LineGroupTotal>();
  const byType: AppropriationLineTotals["byType"] = {};
  let amount = 0;
  let released = 0;
  for (const l of lines) {
    const a = pesos(l.amount);
    amount += a;
    released += pesos(l.allotment?.released_amount);
    const t = (byType[l.type] ??= { count: 0, amount: 0 });
    t.count += 1;
    t.amount += a;
    addTo(byClass, l.allotment_class, a);
    addTo(byFund, l.fund_source, a);
  }
  const sorted = (m: Map<number, LineGroupTotal>) => [...m.values()].sort((x, y) => y.amount - x.amount);
  return { count: lines.length, amount, released, byType, byClass: sorted(byClass), byFund: sorted(byFund), lines };
}

/* ── Allotment class colours (RAOPS blue, RAOMO red, RAOCO green, RAOFE amber) ── */

export const REGISTRY_STYLE: Record<AllotmentRegistryCode, { tone: BadgeTone; color: string }> = {
  RAOPS: { tone: "blue", color: "#2563eb" },
  RAOMO: { tone: "red", color: "#dc2626" },
  RAOCO: { tone: "green", color: "#16a34a" },
  RAOFE: { tone: "amber", color: "#f59e0b" },
};

/** Best guess of a class's registry from its code, for when the class list hasn't loaded. */
export function guessRegistry(code: string | undefined): AllotmentRegistryCode | null {
  const c = (code ?? "").toUpperCase();
  if (c in REGISTRY_STYLE) return c as AllotmentRegistryCode;
  if (c === "PS") return "RAOPS";
  if (c === "MOOE" || c === "MO") return "RAOMO";
  if (c === "CO") return "RAOCO";
  if (c === "FE" || c === "FINEX") return "RAOFE";
  return null;
}

export const FUND_COLORS = ["#2563eb", "#f59e0b", "#16a34a", "#dc2626", "#7c3aed", "#0891b2", "#db2777", "#64748b"];

/* ── Line status, from its allotment's releases ── */

export function lineStatus(l: AppropriationLine): { label: string; tone: BadgeTone } {
  if (!l.allotment) return { label: "Unallotted", tone: "gray" };
  const amount = pesos(l.amount);
  const released = pesos(l.allotment.released_amount);
  if (amount > 0 && released >= amount) return { label: "Released", tone: "blue" };
  if (released > 0) return { label: "Partly released", tone: "green" };
  return { label: "Allotted", tone: "amber" };
}

/** Short tab label for each appropriation type. */
export const TYPE_TAB_LABELS: Record<AppropriationType, string> = {
  gaa: "GAA",
  supplemental: "Supplemental",
  continuing: "Continuing",
  automatic: "Automatic Appropriations",
  unprogrammed: "Unprogrammed",
};
