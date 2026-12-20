"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, ChevronLeft, ExternalLink, Pencil, Send, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { FormAlert } from "@/components/forms/FormAlert";
import { ErrorState } from "@/components/shared/ErrorState";
import { BackendRequired } from "@/components/backend/DataSourceNotice";
import { PromptDialog } from "@/components/backend/PromptDialog";
import { ApprovalRequestPanel } from "@/features/approvals/components/ApprovalRequestView";
import { useGetAllotmentRecordQuery } from "@/features/allotments/services/allotmentRecordsApi";
import { useCan } from "@/hooks/useCan";
import { useNotify } from "@/hooks/useNotify";
import { ROUTES } from "@/lib/constants/routes";
import { formatCurrency, formatDateTime } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import { useObligationBalance } from "../../records/balance";
import {
  useCancelObligationRecordMutation,
  useDeleteObligationAttachmentMutation,
  useDeleteObligationRecordMutation,
  useGetObligationRecordQuery,
  useSubmitObligationRecordMutation,
} from "../../services/obligationRecordsApi";
import { obligationCan, type ObligationAttachment, type ObligationRecord } from "../../types/records";
import { AllotmentBalanceCard, AttachmentsCard, LineItemsCard, ObligationInfoCard } from "./ObligationCards";
import { ObligationStepper } from "./ObligationStepper";

export function ObligationDetailView({ id }: { id: string }) {
  return (
    <BackendRequired>
      <ObligationDetail id={id} />
    </BackendRequired>
  );
}

type Dialog = { kind: "submit" } | { kind: "cancel" } | { kind: "delete" } | { kind: "removeDoc"; doc: ObligationAttachment } | null;

const DESCRIPTIONS: Record<ObligationRecord["status"], string> = {
  draft: "A draft: edit it, attach the supporting documents, then submit it for approval.",
  pending: "Submitted: waiting for the approvers. It counts as obligated after the last approval.",
  rejected: "Rejected by an approver: edit it and submit it again, or cancel it.",
  obligated: "Approved: the amount is obligated against the allotment.",
  cancelled: "Cancelled: it holds no money.",
};

function ObligationDetail({ id }: { id: string }) {
  const router = useRouter();
  const notify = useNotify();
  const canManage = useCan("obligations.manage");
  const { data: o, isLoading, error, refetch } = useGetObligationRecordQuery(id);
  const allotment = useGetAllotmentRecordQuery(o?.allotment_id ?? "", { skip: !o });
  const balance = useObligationBalance(allotment.data, o?.allotment_release_id, o?.id);
  const [submit] = useSubmitObligationRecordMutation();
  const [cancel] = useCancelObligationRecordMutation();
  const [remove] = useDeleteObligationRecordMutation();
  const [removeDoc] = useDeleteObligationAttachmentMutation();
  const [dialog, setDialog] = useState<Dialog>(null);

  if (isLoading) {
    return (
      <>
        <PageHeader title="Obligation" />
        <Skeleton className="h-[640px] w-full rounded-xl" />
      </>
    );
  }
  if (error || !o) {
    return (
      <>
        <PageHeader title="Obligation" />
        <Card>
          <ErrorState error={error} onRetry={refetch} />
        </Card>
      </>
    );
  }

  const can = obligationCan(o);
  const fyClosed = !!o.fiscal_year && o.fiscal_year.status !== "open";
  const outline = "inline-flex h-11 items-center gap-2 rounded-lg border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 hover:bg-gray-50";

  return (
    <>
      <PageHeader title={o.obligation_no} description={DESCRIPTIONS[o.status]} extraCrumbs={[o.obligation_no]} />
      <Card className="mb-5 px-3 py-5 sm:px-6">
        <ObligationStepper obligation={o} />
      </Card>

      {o.status === "cancelled" && (
        <div className="mb-5">
          <FormAlert>
            Cancelled on {o.cancelled_at ? formatDateTime(o.cancelled_at) : "—"}: {o.cancel_reason}
          </FormAlert>
        </div>
      )}
      {o.status === "obligated" && (
        <div className="mb-5">
          <FormAlert tone="success">
            {o.obligation_no} was approved and obligated {formatCurrency(pesos(o.total_amount))}
            {o.obligated_at ? ` on ${formatDateTime(o.obligated_at)}` : ""}.
          </FormAlert>
        </div>
      )}
      {fyClosed && (
        <div className="mb-5">
          <FormAlert>FY {o.fiscal_year?.year} is {o.fiscal_year?.status}: its obligations can no longer be changed.</FormAlert>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-5">
          <ObligationInfoCard
            obligation={o}
            action={
              canManage && can.edit ? (
                <Link href={ROUTES.editObligation(o.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                  <Pencil className="size-3.5" /> Edit Details
                </Link>
              ) : undefined
            }
          />
          <LineItemsCard obligation={o} />
          <AttachmentsCard
            obligation={o}
            canUpload={canManage && can.upload}
            canRemove={canManage && can.removeAttachment}
            onRemove={(doc) => setDialog({ kind: "removeDoc", doc })}
          />
        </div>
        <aside className="min-w-0 space-y-5" aria-label="Allotment balance and approval">
          <AllotmentBalanceCard obligation={o} balance={balance} />
          {o.approval && (
            <>
              <ApprovalRequestPanel requestId={o.approval.id} compact />
              <Link href={ROUTES.approvalRequest(o.approval.id)} className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline">
                Open the approval request <ExternalLink className="size-3.5" />
              </Link>
            </>
          )}
        </aside>
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 mt-5 border-t border-gray-200 bg-surface/95 px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href={ROUTES.obligationManagement} className={outline}>
            <ChevronLeft className="size-4" /> Back to Obligations
          </Link>
          {canManage && (
            <div className="flex flex-wrap items-center gap-3 sm:justify-end">
              {can.delete && (
                <Button variant="ghost" size="lg" onClick={() => setDialog({ kind: "delete" })} className="text-red-700 hover:bg-red-50">
                  <Trash2 className="size-4" /> Delete
                </Button>
              )}
              {can.cancel && (
                <Button variant="outline" size="lg" onClick={() => setDialog({ kind: "cancel" })}>
                  <Ban className="size-4" /> Cancel Obligation
                </Button>
              )}
              {can.edit && (
                <Link href={ROUTES.editObligation(o.id)} className={outline}>
                  <Pencil className="size-4" /> Edit
                </Link>
              )}
              {can.submit && (
                <Button size="lg" onClick={() => setDialog({ kind: "submit" })}>
                  <Send className="size-4" /> {o.status === "rejected" ? "Resubmit for Approval" : "Submit for Approval"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <PromptDialog
        open={dialog?.kind === "submit"}
        title={`Submit ${o.obligation_no} for approval?`}
        description={`${formatCurrency(pesos(o.total_amount))} will be held against ${o.allotment?.allotment_no ?? "the allotment"} while it waits for approval. It can't be edited until an approver rejects it.`}
        confirmLabel={o.status === "rejected" ? "Resubmit" : "Submit"}
        reason={{ label: "Remarks for the approvers", optional: true, max: 1000 }}
        onClose={() => setDialog(null)}
        onConfirm={async (remarks) => {
          await submit({ id: o.id, remarks: remarks.trim() || undefined }).unwrap();
          notify("success", "Submitted for approval", o.obligation_no);
        }}
      />
      <PromptDialog
        open={dialog?.kind === "cancel"}
        title={`Cancel ${o.obligation_no}?`}
        description="A cancelled obligation holds no money and can't be changed again. This is final."
        confirmLabel="Cancel obligation"
        danger
        reason={{ label: "Reason" }}
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          await cancel({ id: o.id, reason }).unwrap();
          notify("success", "Obligation cancelled", o.obligation_no);
        }}
      />
      <PromptDialog
        open={dialog?.kind === "delete"}
        title={`Delete ${o.obligation_no}?`}
        description="Removes this draft with its items and documents. Its number is not reused."
        confirmLabel="Delete"
        danger
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          await remove(o.id).unwrap();
          notify("success", "Obligation deleted", o.obligation_no);
          router.push(ROUTES.obligationManagement);
        }}
      />
      <PromptDialog
        open={dialog?.kind === "removeDoc"}
        title={dialog?.kind === "removeDoc" ? `Remove ${dialog.doc.original_name}?` : ""}
        confirmLabel="Remove"
        danger
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          if (dialog?.kind !== "removeDoc") return;
          await removeDoc({ id: o.id, attachmentId: dialog.doc.id }).unwrap();
          notify("success", "Document removed", dialog.doc.original_name);
        }}
      />
    </>
  );
}
