"use client";

import { useRef, useState } from "react";
import { BarChart3, Download, FileText, ListChecks, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { CardTitle } from "@/features/allotments/components/detail/InfoCards";
import { useNotify } from "@/hooks/useNotify";
import { saveDownloadedFile } from "@/lib/api/api-client";
import { getErrorMessage } from "@/lib/api/error-handler";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatDate, formatDateTime, formatFileSize } from "@/lib/utils/format";
import { obligationRecordsService } from "@/services/backend";
import { pesos } from "@/types/backend";
import type { ObligationBalance } from "../../records/balance";
import { useUploadObligationAttachmentMutation } from "../../services/obligationRecordsApi";
import { OBLIGATION_DOCUMENT_TYPES, type ObligationAttachment, type ObligationDocumentType, type ObligationRecord } from "../../types/records";
import { ObligationStatusBadge } from "../ObligationStatusBadge";

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-2 border-b border-gray-50 py-1.5 text-sm last:border-0">
      <dt className="text-gray-600">{label}</dt>
      <dd className="text-gray-900">{children || "—"}</dd>
    </div>
  );
}

const total = (o: ObligationRecord) => pesos(o.total_amount);

export function ObligationInfoCard({ obligation: o, action }: { obligation: ObligationRecord; action?: React.ReactNode }) {
  const cls = o.allotment?.allotment_class;
  const fund = o.allotment?.fund_source;
  return (
    <Card>
      <CardTitle icon={FileText} action={action}>
        Obligation Information
      </CardTitle>
      <div className="grid gap-x-8 px-5 py-3 lg:grid-cols-2">
        <dl>
          <Pair label="Obligation No.">{o.obligation_no}</Pair>
          <Pair label="Obligation Date">{formatDate(o.obligation_date)}</Pair>
          <Pair label="Allotment No.">{o.allotment?.allotment_no}</Pair>
          <Pair label="Allotment Class">{cls ? `${cls.code} - ${cls.description}` : ""}</Pair>
          <Pair label="Tranche">{o.allotment_release?.tranche_label ?? "Whole allotment"}</Pair>
          <Pair label="Fund Source">{fund ? `${fund.code} - ${fund.description}` : ""}</Pair>
          <Pair label="Responsibility Center">{o.organization ? `${o.organization.code} - ${o.organization.name}` : ""}</Pair>
          <Pair label="Particulars">{o.particulars}</Pair>
          <Pair label="Status">
            <ObligationStatusBadge status={o.status} label={o.status_label} />
          </Pair>
        </dl>
        <dl>
          <Pair label="Mode of Procurement">{o.procurement_mode}</Pair>
          <Pair label="APP No.">{o.app_no}</Pair>
          <Pair label="PR No.">{o.pr_no}</Pair>
          <Pair label="PO No.">{o.po_no}</Pair>
          <Pair label="Payee/Supplier">{o.payee.name}</Pair>
          <Pair label="TIN">{o.payee.tin}</Pair>
          <Pair label="Address">{o.payee.address}</Pair>
          <Pair label="Project/Activity">{o.project_activity}</Pair>
          <div className="mt-2 flex justify-between rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-gray-900">
            <span>Total Amount</span>
            <span className="tabular-nums">{formatCurrency(total(o))}</span>
          </div>
        </dl>
      </div>
      {(o.remarks || (o.applicable_documents?.length ?? 0) > 0 || o.created_by) && (
        <div className="space-y-1 border-t border-gray-100 px-5 py-3 text-sm text-gray-700">
          {o.remarks && (
            <p>
              <span className="text-gray-500">Remarks:</span> {o.remarks}
            </p>
          )}
          {!!o.applicable_documents?.length && (
            <p>
              <span className="text-gray-500">Applicable documents:</span> {o.applicable_documents.map((d) => d.label).join(", ")}
            </p>
          )}
          {o.created_by && (
            <p className="text-xs text-gray-500">
              Prepared by {o.created_by.name} on {formatDateTime(o.created_at)}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

export function LineItemsCard({ obligation: o }: { obligation: ObligationRecord }) {
  const items = o.items ?? [];
  return (
    <Card className="overflow-hidden">
      <CardTitle icon={ListChecks}>Obligation Details</CardTitle>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Obligation line items</caption>
          <thead>
            <tr className="bg-gray-50 text-left text-gray-700">
              <th scope="col" className="w-10 px-3 py-2.5 pl-5 font-semibold">#</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">UACS Code</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Particulars / Description</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Quantity</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Unit</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Unit Cost (₱)</th>
              <th scope="col" className="px-3 py-2.5 pr-5 text-right font-semibold">Amount (₱)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((i) => (
              <tr key={i.id}>
                <td className="px-3 py-2 pl-5 text-gray-500">{i.line_no}</td>
                <td className="px-3 py-2 whitespace-nowrap" title={i.uacs_object?.description}>
                  {i.uacs_object?.code ?? i.uacs_object_id}
                  {i.uacs_object && <span className="block text-xs text-gray-500">{i.uacs_object.description}</span>}
                </td>
                <td className="px-3 py-2">{i.particulars}</td>
                <td className="px-3 py-2 text-right tabular-nums">{i.quantity}</td>
                <td className="px-3 py-2">{i.unit}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(pesos(i.unit_cost)).replace("₱", "")}</td>
                <td className="px-3 py-2 pr-5 text-right tabular-nums">{formatCurrency(pesos(i.amount)).replace("₱", "")}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} />
              <td colSpan={3} className="bg-blue-50 px-3 py-3 pr-5">
                <span className="flex justify-between font-semibold text-gray-900">
                  Total Amount (₱) <span className="tabular-nums">{formatCurrency(total(o)).replace("₱", "")}</span>
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** Released money of the allotment (or tranche) and what other obligations hold of it. */
export function AllotmentBalanceCard({ obligation: o, balance }: { obligation: ObligationRecord; balance: ObligationBalance }) {
  const holds = o.status === "pending" || o.status === "obligated";
  const current = o.status === "cancelled" ? 0 : total(o);
  const remaining = balance.available - (holds ? current : 0);
  const rows: [string, string][] = [
    ["Allotment No.", o.allotment?.allotment_no ?? "—"],
    ["Allotment Amount", o.allotment ? formatCurrency(pesos(o.allotment.amount)) : "—"],
    [o.allotment_release ? `${o.allotment_release.tranche_label} Released` : "Released Amount", formatCurrency(balance.released)],
    ["Other Obligations", balance.loading ? "…" : formatCurrency(balance.held)],
  ];
  return (
    <Card>
      <CardTitle icon={BarChart3}>Allotment Balance</CardTitle>
      <dl className="space-y-1 px-5 py-4 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 py-1.5">
            <dt className="text-gray-600">{k}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-2 rounded-lg bg-blue-50 px-2 py-1.5">
          <dt className="font-medium text-blue-900">This Obligation</dt>
          <dd className="font-bold text-blue-900 tabular-nums">{formatCurrency(current)}</dd>
        </div>
        <div className="flex justify-between gap-2 py-1.5">
          <dt className="text-gray-600">{holds ? "Remaining Balance" : "Balance if Submitted"}</dt>
          <dd className={cn("font-semibold tabular-nums", (holds ? remaining : balance.available - current) < 0 && "text-red-600")}>
            {balance.loading ? "…" : formatCurrency(holds ? remaining : balance.available - current)}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

const DOC_TYPES = ["application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "image/jpeg", "image/png"];

/** POST/GET/DELETE /obligations/{id}/attachments. */
export function AttachmentsCard({
  obligation: o,
  canUpload,
  canRemove,
  onRemove,
}: {
  obligation: ObligationRecord;
  canUpload: boolean;
  canRemove: boolean;
  onRemove: (a: ObligationAttachment) => void;
}) {
  const notify = useNotify();
  const [upload, { isLoading }] = useUploadObligationAttachmentMutation();
  const [docType, setDocType] = useState<ObligationDocumentType | "">("");
  const input = useRef<HTMLInputElement>(null);
  const docs = o.attachments ?? [];

  const onFile = async (file?: File) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (!DOC_TYPES.includes(file.type)) return notify("error", "Unsupported file", "Use a PDF, an Excel workbook (.xlsx), or a JPEG or PNG image.");
    if (file.size > 5 * 1024 * 1024) return notify("error", "File too large", "Each document can be at most 5 MB.");
    try {
      await upload({ id: o.id, file, documentType: docType || null }).unwrap();
      notify("success", "Document uploaded", file.name);
    } catch (err) {
      notify("error", "Unable to upload", getErrorMessage(err));
    }
  };

  const download = async (a: ObligationAttachment) => {
    try {
      saveDownloadedFile(await obligationRecordsService.downloadAttachment(a));
    } catch (err) {
      notify("error", "Unable to download", getErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardTitle
        icon={FileText}
        action={
          canUpload ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-56">
                <Select
                  aria-label="Document type of the next upload"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as ObligationDocumentType | "")}
                  options={[{ value: "", label: "Document type (optional)" }, ...OBLIGATION_DOCUMENT_TYPES.map((d) => ({ value: d.value, label: d.label }))]}
                />
              </div>
              <input ref={input} type="file" className="hidden" accept=".pdf,.xlsx,.jpg,.jpeg,.png" onChange={(e) => onFile(e.target.files?.[0])} />
              <Button variant="outline" size="sm" onClick={() => input.current?.click()} loading={isLoading} disabled={docs.length >= 20}>
                <Upload className="size-3.5" /> Upload
              </Button>
            </div>
          ) : undefined
        }
      >
        Attachments ({docs.length})
      </CardTitle>
      <p className="px-5 pt-3 text-xs text-gray-500">PDF, .xlsx, JPEG or PNG; up to 5 MB each and 20 per obligation. They can be removed only while the obligation is a draft or rejected.</p>
      {docs.length ? (
        <div className="overflow-x-auto pb-2">
          <table className="mt-2 w-full text-sm sm:min-w-[560px]">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50 text-left text-gray-700">
                <th className="px-3 py-2 pl-5 font-semibold">File Name</th>
                <th className="hidden px-3 py-2 font-semibold sm:table-cell">Document Type</th>
                <th className="hidden px-3 py-2 font-semibold sm:table-cell">Size</th>
                <th className="hidden px-3 py-2 font-semibold md:table-cell">Uploaded</th>
                <th className="px-3 py-2 pr-5 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="max-w-0 px-3 py-2 pl-5 sm:max-w-none">
                    <span className="flex items-center gap-2">
                      <FileText className={`size-5 shrink-0 ${/pdf/.test(d.mime_type) ? "text-red-600" : /sheet|excel/.test(d.mime_type) ? "text-green-600" : "text-gray-400"}`} aria-hidden />
                      <span className="block truncate font-medium text-gray-900" title={d.original_name}>
                        {d.original_name}
                      </span>
                    </span>
                  </td>
                  <td className="hidden px-3 py-2 text-gray-600 sm:table-cell">{d.document_type_label ?? "—"}</td>
                  <td className="hidden px-3 py-2 text-gray-600 sm:table-cell">{formatFileSize(d.size)}</td>
                  <td className="hidden px-3 py-2 whitespace-nowrap text-gray-600 md:table-cell">{formatDateTime(d.created_at)}</td>
                  <td className="w-px px-3 py-2 pr-5 text-center whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => download(d)} aria-label={`Download ${d.original_name}`}>
                      <Download className="size-4" />
                    </Button>
                    {canRemove && (
                      <Button variant="ghost" size="sm" onClick={() => onRemove(d)} aria-label={`Remove ${d.original_name}`}>
                        <Trash2 className="size-4 text-red-600" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 py-4 text-sm text-gray-500">No documents yet.</p>
      )}
    </Card>
  );
}
