"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Download, FileSpreadsheet, FileText, Loader2, MinusCircle, RotateCcw, Wallet, XCircle } from "lucide-react";
import { MobileCardList } from "@/components/tables/MobileCardList";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Pagination } from "@/components/ui/Pagination";
import { ErrorState } from "@/components/shared/ErrorState";
import { StatCard } from "@/components/shared/StatCard";
import { FormAlert } from "@/components/forms/FormAlert";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils/format";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { pesos } from "@/types/backend";
import { useGetGaaImportQuery } from "../../services/appropriationLinesApi";
import { useGetRevisedCoaStatusQuery } from "../../services/revisedCoaApi";
import { AutoLinkAccountsModal } from "../revised-coa/AutoLinkAccountsModal";
import { ImportedAccountsNotice } from "../revised-coa/ImportedAccountsNotice";
import { importErrorsReceived, selectGaaWizard, wizardReset, type GaaWizardState } from "../../state/gaaWizardSlice";
import { formatAmountCell } from "../../gaa/cells";

const POLL_MS = 2000;
const running = (s?: string) => s === "queued" || s === "processing";

/** Step 4 (Canva p.6): the queued import, polled until it finishes, and what happened to each row. */
export function GaaImportStep() {
  const dispatch = useAppDispatch();
  const { importId, report, excluded, cells } = useAppSelector(selectGaaWizard);
  const [polling, setPolling] = useState(true);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [linking, setLinking] = useState(false);
  const coa = useGetRevisedCoaStatusQuery();
  const query = useGetGaaImportQuery(importId ?? "", { skip: !importId, pollingInterval: polling ? POLL_MS : 0, skipPollingIfUnfocused: false });
  const imp = query.data;
  // Stop polling once the job finished.
  useEffect(() => {
    if (imp && !running(imp.status)) setPolling(false);
  }, [imp]);
  if (query.error && !imp) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const finished = imp && !running(imp.status);
  const Icon = !imp || running(imp.status) ? Loader2 : imp.status === "completed" ? CheckCircle2 : XCircle;

  const fixAndRetry = () => {
    if (!imp?.errors || !report) return;
    // Errors carry `line`: the position in the lines that were sent.
    const sent = report.lines.filter((l) => !excluded.includes(l.row));
    const perRow: GaaWizardState["importErrors"] = {};
    for (const e of imp.errors) {
      const row = sent[e.line]?.row ?? e.row;
      perRow[row] = { ...perRow[row], [e.field]: e.message };
    }
    dispatch(importErrorsReceived(perRow));
  };

  // Results per row: what was sent (in order), and what the job made of it.
  const sent = report ? report.lines.filter((l) => !excluded.includes(l.row)) : [];
  const errorByRow = new Map<number, string>();
  for (const e of imp?.errors ?? []) {
    const row = sent[e.line]?.row ?? e.row;
    errorByRow.set(row, errorByRow.has(row) ? `${errorByRow.get(row)}; ${e.message}` : e.message);
  }
  const results = (report?.lines ?? []).map((l) => {
    const c = cells[l.row] ?? l.cells;
    const status: ResultStatus = excluded.includes(l.row)
      ? "Skipped"
      : !imp || running(imp.status)
        ? "Pending"
        : imp.status === "completed"
          ? "Imported"
          : errorByRow.has(l.row)
            ? "Failed"
            : "Not Imported";
    return { row: l.row, cells: c, status, remarks: errorByRow.get(l.row) ?? (status === "Skipped" ? "Left out on validation" : "") };
  });
  const shown = results.slice((page - 1) * perPage, page * perPage);
  const total = imp?.row_count ?? sent.length;

  const downloadReport = () =>
    downloadCsv(
      `gaa-import-${(imp?.source_name ?? "report").replace(/\.xlsx$/i, "")}`,
      toCsv(
        ["Row", "Org Code", "Organization/Office", "UACS Code", "Description", "Appropriation", "Fund Source", "Allotment Class", "Status", "Remarks"],
        results.map((r) => [r.row, r.cells.organization_code, r.cells.organization_name, r.cells.uacs_object_code, r.cells.uacs_object_description, r.cells.amount, r.cells.fund_source_code, r.cells.allotment_class, r.status, r.remarks]),
      ),
    );

  return (
    <div className="space-y-5">
      <Card
        className={cn(
          "flex flex-col gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5 sm:p-5",
          imp?.status === "completed" ? "border-green-200 bg-green-50/70" : imp?.status === "failed" ? "border-red-200 bg-red-50/70" : "",
        )}
      >
        <span
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-full text-white",
            imp?.status === "completed" ? "bg-green-600" : imp?.status === "failed" ? "bg-red-600" : "bg-gray-400",
          )}
        >
          <Icon className={cn("size-7", (!imp || running(imp.status)) && "animate-spin")} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-lg font-bold sm:text-xl", imp?.status === "completed" ? "text-green-800" : imp?.status === "failed" ? "text-red-700" : "text-gray-900")}>
            {!imp || imp.status === "queued" ? "Import Queued" : imp.status === "processing" ? "Importing…" : imp.status === "completed" ? "Import Completed Successfully!" : "Import Failed"}
          </p>
          <p className="text-sm text-gray-700">
            {!imp || imp.status === "queued"
              ? "Waiting for a worker. This page checks every few seconds."
              : imp.status === "processing"
                ? "Checking the lines again and saving them in one transaction…"
                : imp.status === "completed"
                  ? `Your data has been validated and imported to the system: ${formatNumber(imp.imported_count ?? 0)} appropriation lines created.`
                  : (imp.failure_message ?? "Nothing was saved.")}
          </p>
        </div>
        {imp && (
          <div className="min-w-0 space-y-1 border-t border-gray-200 pt-3 text-sm break-words text-gray-700 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
            <p className="flex items-center gap-2">
              <CalendarDays className="size-4 text-gray-500" aria-hidden />
              {formatDateTime(imp.finished_at ?? imp.created_at)}
            </p>
            {imp.source_name && (
              <p className="flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-gray-500" aria-hidden />
                {imp.source_name}
              </p>
            )}
            <p className="text-xs text-gray-500">
              {imp.level_label}
              {imp.legal_reference ? ` · ${imp.legal_reference}` : ""}
            </p>
          </div>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <StatCard label="Total Records" value={formatNumber(total)} caption="Rows sent" icon={FileText} iconTone="dark" loading={!imp} />
        <StatCard
          label="Imported Records"
          value={imp?.imported_count === null || !imp ? "—" : formatNumber(imp.imported_count)}
          caption={imp?.imported_count ? `${((imp.imported_count / Math.max(total, 1)) * 100).toFixed(1)}%` : undefined}
          captionClassName="text-green-600"
          icon={CheckCircle2}
          iconTone="green"
          loading={!imp}
        />
        <StatCard label="Errors" value={formatNumber(imp?.error_count ?? 0)} caption={imp?.status === "failed" ? "Nothing was saved" : undefined} captionClassName="text-red-600" icon={XCircle} iconTone="red" loading={!imp} />
        <StatCard label="Skipped" value={formatNumber(excluded.length)} caption="Left out on validation" captionClassName="text-amber-600" icon={MinusCircle} iconTone="amber" loading={!imp} />
        <StatCard label="Total Amount" value={imp?.total_amount ? formatCurrency(pesos(imp.total_amount)) : "—"} caption="Of the imported lines" icon={Wallet} iconTone="blue" loading={!imp} />
      </div>

      {imp?.status === "completed" && coa.data?.available && <ImportedAccountsNotice importId={imp.id} imported={imp.imported_count ?? 0} onReview={() => setLinking(true)} />}

      {imp?.status === "failed" && imp.errors && imp.errors.length > 0 && (
        <FormAlert>
          {formatNumber(imp.error_count ?? imp.errors.length)} problem(s) found
          {imp.error_count && imp.error_count > imp.errors.length ? ` (first ${imp.errors.length} shown)` : ""}. Master data or saved lines changed since you submitted. Use &ldquo;Correct the Rows&rdquo; to fix them.
        </FormAlert>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-4 pb-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:p-5 sm:pb-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Import Results</h2>
            <p className="text-sm text-gray-500">Detailed list of records processed during import.</p>
          </div>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button variant="outline" onClick={downloadReport} disabled={!results.length}>
              <Download className="size-4" /> Download Report
            </Button>
            {finished && imp.status === "failed" && imp.errors?.length ? (
              <Button variant="outline" onClick={fixAndRetry}>
                <FileText className="size-4" /> Correct the Rows
              </Button>
            ) : null}
            {finished && (
              <Button onClick={() => dispatch(wizardReset())}>
                <RotateCcw className="size-4" /> Import Again
              </Button>
            )}
          </div>
        </div>
        <MobileCardList
          label="Import results"
          className="border-t border-gray-100"
          rows={shown}
          rowKey={(r) => r.row}
          title={(r) => r.cells.uacs_object_description ?? r.cells.uacs_object_code ?? `Row ${r.row}`}
          badge={(r) => <Badge tone={RESULT_TONE[r.status]}>{r.status}</Badge>}
          fields={(r) => [
            { label: "Appropriation", value: r.cells.amount ? `₱ ${formatAmountCell(r.cells.amount)}` : "-" },
            { label: "Row in file", value: r.row },
            { label: "Organization", value: [r.cells.organization_code, r.cells.organization_name].filter(Boolean).join(" · ") || "-", wide: true },
            { label: "UACS Code", value: r.cells.uacs_object_code ?? "-" },
            { label: "Fund / Class", value: [r.cells.fund_source_code, r.cells.allotment_class].filter(Boolean).join(" · ") || "-" },
            ...(r.remarks ? [{ label: "Remarks", value: <span className="text-red-600">{r.remarks}</span>, wide: true }] : []),
          ]}
        />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50 text-left text-gray-700">
                {["#", "Org Code", "Organization/Office", "UACS Code", "Description", "Appropriation", "Fund Source", "Allotment Class", "Status", "Remarks"].map((h) => (
                  <th key={h} className={cn("px-3 py-2.5 font-semibold whitespace-nowrap first:pl-5", h === "Appropriation" && "text-right", h === "Status" && "text-center")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shown.map((r) => (
                <tr key={r.row}>
                  <td className="px-3 py-2 pl-5 text-gray-500">{r.row}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.cells.organization_code ?? "-"}</td>
                  <td className="px-3 py-2">{r.cells.organization_name ?? "-"}</td>
                  <td className="px-3 py-2">{r.cells.uacs_object_code ?? "-"}</td>
                  <td className="px-3 py-2">{r.cells.uacs_object_description ?? "-"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.cells.amount ? `₱ ${formatAmountCell(r.cells.amount)}` : "-"}</td>
                  <td className="px-3 py-2">{r.cells.fund_source_code ?? "-"}</td>
                  <td className="px-3 py-2">{r.cells.allotment_class ?? "-"}</td>
                  <td className="px-3 py-2 text-center">
                    <Badge tone={RESULT_TONE[r.status]}>{r.status}</Badge>
                  </td>
                  <td className="max-w-64 px-3 py-2 text-xs text-red-600">{r.remarks || <span className="text-gray-400">-</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          {!results.length && <p className="px-5 py-10 text-center text-sm text-gray-500">The rows of this import aren&apos;t available on this page any more.</p>}
        </div>
        {results.length > 0 && (
          <div className="border-t border-gray-100">
            <Pagination page={page} pageSize={perPage} total={results.length} onPageChange={setPage} pageSizeOptions={[10, 25, 50, 100]} onPageSizeChange={(n) => { setPerPage(n); setPage(1); }} />
          </div>
        )}
      </Card>

      {imp?.status === "completed" && (
        <div className="flex sm:justify-end">
          <Link href={ROUTES.appropriations} className="inline-flex h-11 w-full items-center justify-center gap-2 sm:w-auto rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
            View Appropriations
          </Link>
        </div>
      )}
      {imp?.status === "completed" && (
        <AutoLinkAccountsModal open={linking} scope={{ appropriation_import_id: imp.id }} onClose={() => setLinking(false)} title="Link the imported lines to Revised COA accounts" />
      )}
    </div>
  );
}

type ResultStatus = "Imported" | "Skipped" | "Failed" | "Not Imported" | "Pending";
const RESULT_TONE: Record<ResultStatus, BadgeTone> = { Imported: "green", Skipped: "amber", Failed: "red", "Not Imported": "gray", Pending: "blue" };
