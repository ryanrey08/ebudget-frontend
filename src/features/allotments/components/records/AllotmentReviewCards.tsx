"use client";

import { BarChart3, Check, CircleCheck, CircleX, History, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { REGISTRY_STYLE } from "@/features/appropriations/lines/summary";
import { useGetApprovalRequestQuery } from "@/features/approvals/services/approvalsApi";
import type { ApprovalRequest } from "@/features/approvals/types";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import type { AllotmentRecord, AllotmentRelease } from "../../types/records";

/**
 * The review screens of an allotment (Canva p.11–13: Review by Budget Head,
 * Approved by Accountant, Certified and Approved for Release): the approval
 * path across the top, the allotment's details, and on the right the
 * appropriation balance, a checklist and the audit trail. The approval itself
 * (approve / reject) stays in ApprovalRequestPanel.
 */

/** The tranche whose approval the page follows: the one awaiting approval, else the latest submitted one. */
export function trackedRelease(a: AllotmentRecord): AllotmentRelease | undefined {
  const releases = [...(a.releases ?? [])].sort((x, y) => y.tranche_no - x.tranche_no);
  return releases.find((r) => r.status === "pending" && r.approval) ?? releases.find((r) => r.approval) ?? releases[0];
}

export function useTrackedApproval(a: AllotmentRecord) {
  const release = trackedRelease(a);
  const query = useGetApprovalRequestQuery(release?.approval?.id ?? "", { skip: !release?.approval?.id });
  return { release, request: query.data, loading: query.isLoading };
}

interface PathStep {
  key: string;
  title: string;
  sub?: string;
  at?: string | null;
  state: "done" | "current" | "rejected" | "todo";
}

function pathOf(a: AllotmentRecord, release: AllotmentRelease | undefined, request: ApprovalRequest | undefined): PathStep[] {
  const steps: PathStep[] = [{ key: "prepared", title: "Prepared by", sub: request?.submitted_by.name ?? a.created_by?.name ?? "Budget Officer", at: request?.submitted_at ?? a.created_at, state: request ? "done" : "current" }];
  for (const s of request?.steps ?? [])
    steps.push({
      key: s.id,
      title: s.name,
      sub: s.user.name,
      at: s.acted_at,
      state: s.status === "approved" ? "done" : s.status === "rejected" ? "rejected" : s.id === request?.current_step_id ? "current" : "todo",
    });
  const released = release?.status === "released";
  steps.push({ key: "released", title: "Released", at: release?.released_at, state: released ? "done" : "todo" });
  return steps;
}

export function ApprovalPathCard({ allotment, release, request, loading }: { allotment: AllotmentRecord; release?: AllotmentRelease; request?: ApprovalRequest; loading?: boolean }) {
  if (loading) return <Skeleton className="h-28 w-full" />;
  const steps = pathOf(allotment, release, request);
  return (
    <Card className="px-4 py-4 sm:px-5">
      {/* Phones: a vertical list; wider: the horizontal path of the design. */}
      <ol className="flex flex-col sm:flex-row sm:items-start sm:overflow-x-auto">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0 sm:min-w-32 sm:flex-1 sm:flex-col sm:items-center sm:gap-0 sm:px-2 sm:pb-0 sm:text-center">
            {i > 0 && (
              <span aria-hidden className={cn("absolute top-4 right-1/2 hidden h-0.5 w-full sm:block", s.state === "done" || s.state === "current" || s.state === "rejected" ? "bg-green-500" : "bg-gray-200")} />
            )}
            {i < steps.length - 1 && (
              <span aria-hidden className={cn("absolute top-8 left-[15px] h-[calc(100%-2rem)] w-0.5 sm:hidden", steps[i + 1].state === "todo" ? "bg-gray-200" : "bg-green-500")} />
            )}
            <span
              className={cn(
                "relative flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold",
                s.state === "done" && "border-green-600 bg-green-600 text-white",
                s.state === "current" && "border-brand-600 bg-brand-600 text-white",
                s.state === "rejected" && "border-red-600 bg-red-600 text-white",
                s.state === "todo" && "border-gray-300 bg-white text-gray-600",
              )}
            >
              {s.state === "done" ? <Check className="size-4" strokeWidth={3} /> : s.state === "rejected" ? <CircleX className="size-4" /> : i + 1}
            </span>
            <span className="flex min-w-0 flex-col items-start sm:items-center">
              <span className={cn("text-sm font-semibold sm:mt-2 sm:text-xs", s.state === "todo" ? "text-gray-600" : "text-gray-900")}>{s.title}</span>
              {s.sub && <span className="text-xs text-gray-500">{s.sub}</span>}
              {s.at && s.state !== "todo" && <span className="text-[11px] text-gray-500">{formatDateTime(s.at)}</span>}
              {s.state === "current" && <span className="mt-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">Current Step</span>}
              {s.state === "rejected" && <span className="mt-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">Rejected</span>}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function AllotmentInfoCard({ allotment: a, release, action }: { allotment: AllotmentRecord; release?: AllotmentRelease; action?: React.ReactNode }) {
  const line = a.appropriation;
  const cls = line?.allotment_class;
  const left: [string, React.ReactNode][] = [
    ["Allotment No.", a.allotment_no],
    ["Appropriation No.", line?.appropriation_no ?? `#${a.appropriation_id}`],
    ["Fiscal Year", a.fiscal_year?.name ?? "—"],
    ["Appropriation Title", line?.title ?? "—"],
    ["Organization/Office", line?.organization ? `${line.organization.code} - ${line.organization.name}` : "—"],
    ["Program/Activity", line?.prexc_item?.description ?? "—"],
    ["UACS Code", line?.uacs_object?.code ?? "—"],
    ["Description", line?.uacs_object?.description ?? "—"],
  ];
  const right: [string, React.ReactNode][] = [
    [
      "Allotment Class",
      cls ? (
        <span>
          <Badge tone={REGISTRY_STYLE[cls.registry_code]?.tone ?? "gray"}>{cls.registry_code}</Badge>
          <span className="mt-1 block text-gray-600">{cls.registry_label}</span>
        </span>
      ) : (
        "—"
      ),
    ],
    ["Fund Source", line?.fund_source ? `${line.fund_source.code} - ${line.fund_source.description}` : "—"],
    ["Allotment Amount", <b key="a">{formatCurrency(pesos(a.amount))}</b>],
    ["Tranche", release?.tranche_label ?? "—"],
    ["Release Amount", <b key="r">{release ? formatCurrency(pesos(release.amount)) : "—"}</b>],
    ["Release Date", release ? formatDate(release.release_date) : "—"],
    ["Released / Pending", `${formatCurrency(pesos(a.released_amount))} / ${formatCurrency(pesos(a.pending_amount))}`],
    ["Purpose/Particulars", a.purpose],
  ];
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Allotment Information</h2>
        {action}
      </div>
      <div className="mt-4 grid gap-x-8 md:grid-cols-2">
        {[left, right].map((rows, i) => (
          <dl key={i} className={cn("space-y-2.5 text-sm", i === 1 && "mt-2.5 md:mt-0 md:border-l md:border-gray-100 md:pl-8")}>
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-2 sm:grid-cols-[9.5rem_1fr]">
                <dt className="text-gray-500">{k}</dt>
                <dd className="min-w-0 break-words text-gray-900">
                  <span className="mr-1 text-gray-400">:</span>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </Card>
  );
}

export function AppropriationBalanceCard({ allotment: a }: { allotment: AllotmentRecord }) {
  const total = pesos(a.appropriation?.amount);
  const allotted = a.status === "cancelled" ? 0 : pesos(a.amount);
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
        <BarChart3 className="size-5 text-brand-600" aria-hidden /> Appropriation Balance
      </h2>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-3 px-2 py-1.5">
          <dt className="text-gray-600">Total Appropriation Amount</dt>
          <dd className="font-semibold text-gray-900 tabular-nums">{formatCurrency(total)}</dd>
        </div>
        <div className="flex justify-between gap-3 px-2 py-1.5">
          <dt className="text-gray-600">Total Allotments</dt>
          <dd className="font-semibold text-gray-900 tabular-nums">{formatCurrency(allotted)}</dd>
        </div>
        <div className="flex justify-between gap-3 rounded-md bg-blue-50 px-2 py-2">
          <dt className="font-semibold text-gray-800">Remaining Balance</dt>
          <dd className="font-bold text-gray-900 tabular-nums">{formatCurrency(Math.max(total - allotted, 0))}</dd>
        </div>
      </dl>
    </Card>
  );
}

/** Checks the page can make from the record itself; the backend enforces the real rules. */
export function ValidationChecklistCard({ allotment: a, release }: { allotment: AllotmentRecord; release?: AllotmentRelease }) {
  const line = a.appropriation;
  const releaseInPeriod =
    !!release && !!line && release.release_date >= line.effectivity_date && (!line.expiry_date || release.release_date <= line.expiry_date);
  const items: [string, boolean][] = [
    ["Appropriation exists and is linked", !!line],
    ["UACS Code is set", !!line?.uacs_object],
    ["Allotment class is valid", !!line?.allotment_class],
    ["Amount does not exceed the appropriation", !!line && pesos(a.amount) <= pesos(line.amount) + 1e-9],
    ["Release date is within the effectivity period", releaseInPeriod],
    ["Supporting documents are attached", (a.attachments?.length ?? 0) > 0],
    ["Details are complete", !!a.purpose.trim()],
  ];
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
        <ListChecks className="size-5" aria-hidden /> Validation Checklist
      </h2>
      <ul className="mt-3 space-y-2 text-sm text-gray-700">
        {items.map(([label, ok]) => (
          <li key={label} className="flex items-center gap-2">
            {ok ? <CircleCheck className="size-5 shrink-0 fill-green-600 text-white" aria-label="Passed" /> : <CircleX className="size-5 shrink-0 fill-gray-300 text-white" aria-label="Not met" />}
            {label}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AuditTrailCard({ allotment, release, request }: { allotment: AllotmentRecord; release?: AllotmentRelease; request?: ApprovalRequest }) {
  const steps = pathOf(allotment, release, request);
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
        <History className="size-5" aria-hidden /> Audit Trail / History
      </h2>
      <ol className="mt-3">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-4 left-[7px] h-full w-px bg-gray-200" />}
            <span
              className={cn(
                "relative mt-1 size-[15px] shrink-0 rounded-full border-2",
                s.state === "done" && "border-green-600 bg-green-600",
                s.state === "current" && "border-brand-600 bg-brand-600",
                s.state === "rejected" && "border-red-600 bg-red-600",
                s.state === "todo" && "border-gray-400 bg-white",
              )}
            />
            <div className={cn("min-w-0 flex-1 rounded-md px-2 py-1", s.state === "current" && "bg-brand-50")}>
              <div className="flex flex-wrap justify-between gap-x-3">
                <p className="text-sm font-medium text-gray-900">
                  {s.title}
                  {s.key === "prepared" && s.sub ? ` ${s.sub}` : ""}
                </p>
                {s.at && s.state !== "todo" && <p className="text-xs text-gray-500">{formatDateTime(s.at)}</p>}
              </div>
              <p className={cn("text-xs", s.state === "rejected" ? "text-red-600" : "text-gray-500")}>
                {s.state === "done" ? (s.key === "prepared" ? "Submitted" : s.key === "released" ? "Released" : `By ${s.sub}`) : s.state === "current" ? (s.key === "prepared" ? "Draft" : `Pending with ${s.sub}`) : s.state === "rejected" ? `Rejected by ${s.sub}` : "Pending"}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
