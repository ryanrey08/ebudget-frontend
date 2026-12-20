/**
 * Backend obligations (ORS): /obligations (ObligationResource,
 * ObligationAttachmentResource, backend-api main). An obligation charges one
 * allotment of its own fiscal year, optionally one released tranche of it,
 * and counts as obligated only after the last approver of the
 * `obligation_request` workflow signs. The older types in ./index.ts belong to
 * the demo data (dashboard, BFARS).
 */
import type { BackendPageQuery, IsoDate, IsoDateTime, PesoString, Ulid, UserRef } from "@/types/backend";
import type { FiscalYearStatus } from "@/features/master-data/types";
import type { AllotmentRecordStatus, ReleaseStatus } from "@/features/allotments/types/records";

export type ObligationRecordStatus = "draft" | "pending" | "rejected" | "obligated" | "cancelled";

export const OBLIGATION_RECORD_STATUSES: { value: ObligationRecordStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending", label: "Pending" },
  { value: "rejected", label: "Rejected" },
  { value: "obligated", label: "Obligated" },
  { value: "cancelled", label: "Cancelled" },
];

/** app/Enums/EBudget/ObligationDocumentType.php */
export type ObligationDocumentType = "app" | "approved_allotment" | "purchase_request" | "purchase_order" | "abstract_of_quotations" | "other";

export const OBLIGATION_DOCUMENT_TYPES: { value: ObligationDocumentType; label: string }[] = [
  { value: "app", label: "APP" },
  { value: "approved_allotment", label: "Approved Allotment" },
  { value: "purchase_request", label: "Purchase Request (PR)" },
  { value: "purchase_order", label: "Purchase Order (PO)" },
  { value: "abstract_of_quotations", label: "Canvass/Abstract of Quotations" },
  { value: "other", label: "Other Documents" },
];

export interface ObligationItemRecord {
  id: Ulid;
  line_no: number;
  uacs_object_id: number;
  uacs_object: { id: number; code: string; description: string } | null;
  particulars: string;
  quantity: number;
  unit: string;
  unit_cost: PesoString;
  amount: PesoString;
}

export interface ObligationAttachment {
  id: Ulid;
  obligation_id: Ulid;
  document_type: ObligationDocumentType | null;
  document_type_label: string | null;
  original_name: string;
  mime_type: string;
  size: number;
  uploaded_by: Ulid;
  /** Absolute backend URL; download it through the data proxy (needs the token). */
  download_url: string;
  created_at: IsoDateTime;
}

export interface ObligationApprovalSummary {
  id: Ulid;
  status: "pending" | "approved" | "rejected";
  submitted_at: IsoDateTime;
  completed_at: IsoDateTime | null;
  current_step: { id: Ulid; sequence: number; name: string; user: UserRef | null } | null;
}

export interface ObligationRecord {
  id: Ulid;
  /** OBL-2026-001, assigned when the draft is first saved. */
  obligation_no: string;
  status: ObligationRecordStatus;
  status_label: string;
  fiscal_year_id: Ulid;
  fiscal_year?: { id: Ulid; year: number; name: string; status: FiscalYearStatus };
  obligation_date: IsoDate;
  allotment_id: Ulid;
  allotment?: {
    id: Ulid;
    allotment_no: string;
    amount: PesoString;
    status: AllotmentRecordStatus;
    appropriation_id: number;
    /** null in list rows: fetch GET /obligations/{id} for them. */
    allotment_class: { id: number; code: string; description: string } | null;
    fund_source: { id: number; code: string; description: string } | null;
  };
  allotment_release_id: Ulid | null;
  allotment_release?: {
    id: Ulid;
    tranche_no: number;
    tranche_label: string;
    amount: PesoString;
    release_date: IsoDate;
    status: ReleaseStatus;
  } | null;
  organization_id: number;
  organization?: { id: number; code: string; name: string };
  payee: { name: string; tin: string | null; address: string | null };
  particulars: string;
  app_no: string | null;
  pr_no: string | null;
  po_no: string | null;
  procurement_mode: string | null;
  project_activity: string | null;
  remarks: string | null;
  total_amount?: PesoString;
  /** Absent in list rows. */
  items?: ObligationItemRecord[];
  applicable_documents?: { document_type: ObligationDocumentType; label: string }[];
  attachments?: ObligationAttachment[];
  /** null when never submitted. */
  approval?: ObligationApprovalSummary | null;
  obligated_at: IsoDateTime | null;
  cancel_reason: string | null;
  cancelled_at: IsoDateTime | null;
  created_by?: UserRef;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

export interface ObligationRecordQuery extends BackendPageQuery {
  fiscal_year_id?: Ulid;
  allotment_id?: Ulid;
  allotment_release_id?: Ulid;
  organization_id?: number;
  status?: ObligationRecordStatus;
  /** Obligation no., payee, particulars, PR no. or PO no.; up to 100 characters. */
  search?: string;
}

export interface ObligationItemInput {
  uacs_object_id: number;
  particulars: string;
  quantity: number;
  unit: string;
  unit_cost: PesoString;
}

/** Create body; PATCH takes any of these (items and applicable_documents replace the whole list). */
export interface ObligationRecordInput {
  allotment_id: Ulid;
  allotment_release_id: Ulid | null;
  obligation_date: IsoDate;
  organization_id: number;
  payee_name: string;
  payee_tin: string | null;
  payee_address: string | null;
  particulars: string;
  app_no: string | null;
  pr_no: string | null;
  po_no: string | null;
  procurement_mode: string | null;
  project_activity: string | null;
  remarks: string | null;
  items: ObligationItemInput[];
  applicable_documents: ObligationDocumentType[];
}

/** What the status table of the integration guide allows; the server enforces it either way. */
export const obligationCan = (o: Pick<ObligationRecord, "status" | "approval" | "fiscal_year">) => {
  const open = !o.fiscal_year || o.fiscal_year.status === "open";
  const editable = open && (o.status === "draft" || o.status === "rejected");
  return {
    edit: editable,
    submit: editable,
    delete: open && o.status === "draft" && !o.approval,
    cancel: open && (o.status === "draft" || o.status === "rejected"),
    upload: o.status !== "cancelled",
    removeAttachment: editable,
  };
};
