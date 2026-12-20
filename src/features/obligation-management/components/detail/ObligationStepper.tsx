import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/format";
import type { ObligationRecord } from "../../types/records";

type State = "done" | "current" | "pending" | "stopped";

/** Prepared → For Approval (the current approval step) → Obligated, from the obligation's status. */
export function ObligationStepper({ obligation: o }: { obligation: ObligationRecord }) {
  const a = o.approval;
  const stages: { title: string; sub: string; state: State }[] = [
    {
      title: "Prepared",
      sub: o.created_by?.name ?? formatDateTime(o.created_at),
      state: o.status === "draft" ? "current" : o.status === "cancelled" && !a ? "stopped" : "done",
    },
    {
      title: "For Approval",
      sub:
        o.status === "pending" && a?.current_step
          ? `${a.current_step.sequence}. ${a.current_step.name}${a.current_step.user ? ` · ${a.current_step.user.name}` : ""}`
          : o.status === "rejected"
            ? "Rejected — edit and resubmit"
            : a?.submitted_at
              ? `Submitted ${formatDateTime(a.submitted_at)}`
              : "Not yet submitted",
      state: o.status === "pending" ? "current" : o.status === "rejected" ? "stopped" : o.status === "obligated" ? "done" : o.status === "cancelled" && a ? "stopped" : "pending",
    },
    {
      title: o.status === "cancelled" ? "Cancelled" : "Obligated",
      sub: o.status === "cancelled" ? (o.cancelled_at ? formatDateTime(o.cancelled_at) : "") : o.obligated_at ? formatDateTime(o.obligated_at) : "",
      state: o.status === "obligated" ? "done" : o.status === "cancelled" ? "stopped" : "pending",
    },
  ];
  return (
    <ol className="grid grid-cols-1 gap-y-4 sm:grid-cols-3" aria-label="Obligation progress">
      {stages.map((s, i) => (
        <li key={s.title} className="relative flex gap-3 sm:flex-col sm:items-center sm:text-center">
          {i > 0 && <span aria-hidden className={cn("absolute top-4 right-1/2 hidden h-0.5 w-full sm:block", s.state === "pending" ? "bg-gray-200" : "bg-brand-300")} />}
          <span
            className={cn(
              "relative flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold",
              s.state === "done" && "border-green-600 bg-green-600 text-white",
              s.state === "current" && "border-brand-600 bg-brand-600 text-white",
              s.state === "pending" && "border-gray-300 bg-white text-gray-500",
              s.state === "stopped" && "border-red-600 bg-red-600 text-white",
            )}
          >
            {s.state === "done" ? <Check className="size-4" /> : s.state === "stopped" ? <X className="size-4" /> : i + 1}
          </span>
          <span className="min-w-0 sm:mt-2">
            <span className="block text-sm font-semibold text-gray-900">{s.title}</span>
            {s.sub && <span className="block text-xs text-gray-500">{s.sub}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
