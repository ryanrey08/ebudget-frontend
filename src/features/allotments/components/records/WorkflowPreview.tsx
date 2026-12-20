"use client";

import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useGetApprovalWorkflowsQuery } from "@/features/approvals/services/approvalsApi";
import type { ApprovalModule } from "@/features/approvals/types";
import { useCan } from "@/hooks/useCan";
import { ROUTES } from "@/lib/constants/routes";

/** The active `allotment` workflow's steps a submitted tranche goes through. */
export function WorkflowPreview() {
  const canView = useCan("approval_workflows.view");
  const workflows = useGetApprovalWorkflowsQuery({ module: "allotment", is_active: 1 }, { skip: !canView });
  const active = workflows.data?.items[0];
  return (
    <Card>
      <CardHeader title="Approval steps" description="Each tranche is approved on its own. Money counts as released after the last step." />
      <CardBody>
        {!canView ? (
          <p className="text-sm text-gray-500">Submitted tranches go through the active allotment workflow.</p>
        ) : workflows.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : active ? (
          <ol className="space-y-2 text-sm">
            {active.steps.map((s) => (
              <li key={s.id} className="flex gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">{s.sequence}</span>
                <span>
                  <span className="font-medium text-gray-900">{s.name}</span>
                  <span className="block text-xs text-gray-500">
                    {s.user.name}
                    {s.signatory && ` · signs as ${s.signatory.position}`}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-amber-700">
            The allotment module has no active approval workflow, so tranches can be saved but not submitted.{" "}
            <Link href={ROUTES.approvalWorkflows} className="font-medium underline">
              Set one up
            </Link>
            .
          </p>
        )}
      </CardBody>
    </Card>
  );
}

/**
 * The approval path as a horizontal stepper (Canva p.10 "Approval Workflow"): who prepares it,
 * then the active workflow's steps, then the final state (Released, or Obligated for obligations).
 */
export function WorkflowStepper({
  preparedBy,
  module = "allotment",
  finalLabel = "Released",
}: {
  preparedBy?: string;
  module?: ApprovalModule;
  finalLabel?: string;
}) {
  const canView = useCan("approval_workflows.view");
  const workflows = useGetApprovalWorkflowsQuery({ module, is_active: 1 }, { skip: !canView });
  const active = workflows.data?.items[0];
  if (canView && workflows.isLoading) return <Skeleton className="h-20 w-full" />;
  const steps = [
    { key: "prepared", title: "Prepared by", sub: preparedBy ?? "Budget Officer" },
    ...(active?.steps ?? []).map((s) => ({ key: s.id, title: s.name, sub: s.user.name })),
    { key: "final", title: finalLabel, sub: "" },
  ];
  return (
    <div>
      {/* Phones: a vertical list; wider: horizontal. */}
      <ol className="flex flex-col pb-1 sm:flex-row sm:items-start sm:overflow-x-auto">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex gap-3 pb-3 last:pb-0 sm:min-w-28 sm:flex-1 sm:flex-col sm:items-center sm:gap-0 sm:px-2 sm:pb-0 sm:text-center">
            {i > 0 && <span aria-hidden className={`absolute top-3.5 right-1/2 hidden h-px w-full sm:block ${i === 1 ? "bg-brand-300" : "bg-gray-200"}`} />}
            {i < steps.length - 1 && <span aria-hidden className="absolute top-7 left-[13px] h-[calc(100%-1.75rem)] w-px bg-gray-200 sm:hidden" />}
            <span
              className={`relative flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold ${i === 0 ? "border-brand-600 bg-brand-600 text-white" : "border-gray-300 bg-white text-gray-600"}`}
            >
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-col items-start sm:items-center">
              <span className={`text-sm font-semibold sm:mt-2 sm:text-xs ${i === 0 ? "text-gray-900" : "text-gray-600"}`}>{s.title}</span>
              {s.sub && <span className="text-xs text-gray-500">{s.sub}</span>}
              {i === 0 && <span className="mt-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">Current Step</span>}
            </span>
          </li>
        ))}
      </ol>
      {canView && !active && (
        <p className="mt-3 text-sm text-amber-700">
          {module === "obligation_request"
            ? "Obligation requests have no active approval workflow, so obligations can be saved but not submitted."
            : "The allotment module has no active approval workflow, so tranches can be saved but not submitted."}{" "}
          <Link href={ROUTES.approvalWorkflows} className="font-medium underline">
            Set one up
          </Link>
          .
        </p>
      )}
    </div>
  );
}
