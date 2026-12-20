import { BACKEND, backendPath } from "@/lib/api/endpoints";
import type { Paginated } from "@/types/api";
import type {
  ObligationAttachment,
  ObligationDocumentType,
  ObligationRecord,
  ObligationRecordInput,
  ObligationRecordQuery,
} from "@/features/obligation-management/types/records";
import { backend, compact } from "./http";

/**
 * Backend obligations (ORS), /api/v1/ebudget/obligations. Every answer is the
 * whole obligation except the attachment upload (the attachment) and the
 * deletes (204). The list's `meta.total_amount` sums every matching
 * obligation on every page, whatever its status. Approving and rejecting go
 * through /approval-requests with `approval.id`.
 */
export const obligationRecordsService = {
  list: (query: ObligationRecordQuery) => backend.get<Paginated<ObligationRecord>>(BACKEND.obligations, compact(query)),
  get: (id: string) => backend.get<ObligationRecord>(BACKEND.obligation(id)),
  /** 201, a draft; obligation_no is assigned on this first save. */
  create: (input: ObligationRecordInput) => backend.post<ObligationRecord>(BACKEND.obligations, input),
  /** Draft or rejected only. items and applicable_documents, when sent, replace the whole list. */
  update: (id: string, input: Partial<ObligationRecordInput>) => backend.patch<ObligationRecord>(BACKEND.obligation(id), input),
  /** Only a draft never submitted (409 obligation_not_deletable otherwise). */
  remove: (id: string) => backend.delete(BACKEND.obligation(id)),
  /** Draft or rejected → pending. 409 no_active_approval_workflow; 422 on `items` when the balance no longer fits. */
  submit: (id: string, remarks?: string) => backend.post<ObligationRecord>(BACKEND.obligationSubmit(id), remarks ? { remarks } : {}),
  cancel: (id: string, reason: string) => backend.post<ObligationRecord>(BACKEND.obligationCancel(id), { reason }),

  /** PDF, .xlsx, JPEG or PNG (checked by content), ≤ 5 MB, up to 20 per obligation. 201 with the attachment. */
  uploadAttachment: (id: string, file: File, documentType?: ObligationDocumentType | null) =>
    backend.upload<ObligationAttachment>(BACKEND.obligationAttachments(id), { file, document_type: documentType ?? undefined }),
  /** Only while draft or rejected (409 obligation_attachments_locked). */
  deleteAttachment: (id: string, attachmentId: string) => backend.delete(BACKEND.obligationAttachment(id, attachmentId)),
  /** download_url needs the bearer token, so it goes through the data proxy. */
  downloadAttachment: (attachment: ObligationAttachment) => backend.download(backendPath(attachment.download_url), attachment.original_name),
};
