"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, CircleCheck, CircleX, Download, FileText, MinusCircle, Search, Wallet, XCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { StatCard } from "@/components/shared/StatCard";
import { FormAlert } from "@/components/forms/FormAlert";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCurrency, formatNumber } from "@/lib/utils/format";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { pesos } from "@/types/backend";
import { cellEdited, rowExcluded, selectGaaWizard, stepChanged, wizardReset } from "../../state/gaaWizardSlice";
import { GaaAccountCheckPanel, type GaaCheckLine } from "../revised-coa/GaaAccountCheckPanel";
import { formatAmountCell } from "../../gaa/cells";
import { GAA_CELL_FIELDS, GAA_CELL_HEADINGS, type GaaCellField } from "../../types/lines";

type View = "all" | "errors" | "valid";

const pct = (part: number, whole: number) => `${whole ? ((part / whole) * 100).toFixed(1) : "0.0"}%`;

/** Step 2 (Canva p.4): the backend's report on every row, with the cells editable so errors can be corrected. */
export function GaaValidateStep() {
  const dispatch = useAppDispatch();
  const { report, cells, excluded, importErrors, fileName } = useAppSelector(selectGaaWizard);
  const [view, setView] = useState<View>("all");
  const [searchDraft, setSearchDraft] = useState("");
  const search = useDebouncedValue(searchDraft.trim().toLowerCase(), 250);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  useEffect(() => setPage(1), [view, search, perPage]);

  /** Errors per row and field: the validation report's, replaced by the import's once it answered. */
  const errorsByRow = useMemo(() => {
    const out: Record<number, Partial<Record<string, string>>> = {};
    if (Object.keys(importErrors).length) return importErrors as Record<number, Partial<Record<string, string>>>;
    for (const e of report?.errors ?? []) out[e.row] = { ...out[e.row], [e.field]: e.message };
    return out;
  }, [report, importErrors]);

  /** The rows to import, with the codes as corrected here, for the Revised COA check. */
  const accountLines = useMemo<GaaCheckLine[]>(
    () =>
      (report?.lines ?? [])
        .filter((l) => !excluded.includes(l.row))
        .map((l) => ({
          row: l.row,
          uacs_object_code: (cells[l.row]?.uacs_object_code ?? l.uacs_object_code ?? "").trim() || null,
          uacs_object_description: (cells[l.row]?.uacs_object_description ?? l.uacs_object_description ?? "").trim() || null,
        })),
    [report, cells, excluded],
  );
  const debouncedLines = useDebouncedValue(accountLines, 600);

  /** Errors per column, most frequent first (the Validation Summary). */
  const topErrors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of Object.values(errorsByRow))
      for (const field of Object.keys(row)) {
        const heading = field === "row" ? "Row" : (GAA_CELL_HEADINGS[field as GaaCellField]?.heading ?? field);
        counts.set(heading, (counts.get(heading) ?? 0) + 1);
      }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [errorsByRow]);

  if (!report) return null;
  const hasErrors = (row: number) => !!errorsByRow[row] && Object.keys(errorsByRow[row]).length > 0;
  const excludedSet = new Set(excluded);
  const errorRows = report.lines.filter((l) => hasErrors(l.row));
  const validCount = report.lines.length - errorRows.length;
  const byView = view === "errors" ? errorRows : view === "valid" ? report.lines.filter((l) => !hasErrors(l.row)) : report.lines;
  const rows = search
    ? byView.filter((l) => GAA_CELL_FIELDS.some((f) => (cells[l.row]?.[f] ?? "").toLowerCase().includes(search)) || String(l.row) === search)
    : byView;
  const shown = rows.slice((page - 1) * perPage, page * perPage);
  const included = report.lines.length - excluded.length;
  const fromImport = Object.keys(importErrors).length > 0;
  const total = report.summary.rows;

  const downloadErrors = () => {
    const out: (string | number)[][] = [];
    for (const l of errorRows)
      for (const [field, message] of Object.entries(errorsByRow[l.row] ?? {})) {
        const h = GAA_CELL_HEADINGS[field as GaaCellField];
        out.push([l.row, h?.column ?? "", h?.heading ?? field, cells[l.row]?.[field as GaaCellField] ?? "", message ?? ""]);
      }
    downloadCsv(`gaa-errors-${(fileName ?? "upload").replace(/\.xlsx$/i, "")}`, toCsv(["Row", "Column", "Heading", "Value", "Error"], out));
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <StatCard label="Total Records" value={formatNumber(total)} caption="Rows in file" icon={FileText} iconTone="dark" />
        <StatCard label="Valid Records" value={formatNumber(validCount)} caption={pct(validCount, total)} captionClassName="text-green-600" icon={CircleCheck} iconTone="green" />
        <StatCard label="Records with Errors" value={formatNumber(errorRows.length)} caption={pct(errorRows.length, total)} captionClassName="text-red-600" icon={CircleX} iconTone="red" />
        <StatCard label="Rows Left Out" value={formatNumber(excluded.length)} caption="Won't be imported" captionClassName="text-amber-600" icon={MinusCircle} iconTone="amber" />
        <StatCard label="Total Amount" value={formatCurrency(pesos(report.summary.total_amount))} caption="Of every parsed amount" icon={Wallet} iconTone="blue" />
      </div>

      {fromImport ? (
        <FormAlert>The import was refused: correct the highlighted cells (or leave rows out) and import again. Nothing was saved.</FormAlert>
      ) : report.valid ? (
        <FormAlert tone="success">Every row passed validation. Duplicates of lines already saved are checked when you import.</FormAlert>
      ) : (
        <FormAlert tone="info">Correct the highlighted cells below. Your corrections are checked again, with the same rules, when you import.</FormAlert>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label="Rows to show" className="flex gap-2 overflow-x-auto">
            {(
              [
                ["all", `All (${formatNumber(report.lines.length)})`],
                ["errors", `Errors (${formatNumber(errorRows.length)})`],
                ["valid", `Valid (${formatNumber(validCount)})`],
              ] as [View, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "h-9 shrink-0 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors sm:px-4",
                  view === v ? "bg-brand-600 text-white shadow-sm" : "text-gray-700 hover:bg-gray-100",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:gap-3">
            <p className="text-sm text-gray-500">
              {formatNumber(included)} of {formatNumber(report.lines.length)} rows will be imported
            </p>
            <div className="w-full sm:w-80">
              <Input
                type="search"
                aria-label="Search rows"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search by Org Code, UACS Code, Description…"
                leftIcon={<Search className="size-4" />}
              />
            </div>
          </div>
        </div>
        <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500 lg:hidden">Swipe the table sideways to see and correct every column.</p>
        <div className="overflow-x-auto border-t border-gray-100">
          <table className="w-full min-w-[1500px] text-[13px]">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-700">
                <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2.5 font-semibold">#</th>
                <th className="px-2 py-2.5 text-center font-semibold">Status</th>
                <th className="px-2 py-2.5 text-center font-semibold">Import</th>
                {GAA_CELL_FIELDS.map((f) => (
                  <th key={f} className="px-2 py-2.5 font-semibold whitespace-nowrap">
                    {GAA_CELL_HEADINGS[f].heading}
                  </th>
                ))}
                <th className="px-3 py-2.5 font-semibold">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shown.map((line) => {
                const rowErrors = errorsByRow[line.row] ?? {};
                const bad = hasErrors(line.row);
                const out = excludedSet.has(line.row);
                return (
                  <tr key={line.row} className={cn(bad && !out && "bg-red-50", out && "opacity-50")}>
                    {/* Sticky so the row number stays in view while the 12 columns scroll sideways. */}
                    <td className={cn("sticky left-0 z-10 px-3 py-2 align-top font-medium text-gray-900", bad && !out ? "bg-red-50" : "bg-white")}>{line.row}</td>
                    <td className="px-2 py-2 text-center align-top">
                      {bad ? <XCircle className="mx-auto size-5 fill-red-600 text-white" aria-label="Has errors" /> : <CheckCircle2 className="mx-auto size-5 fill-green-600 text-white" aria-label="Valid" />}
                    </td>
                    <td className="px-2 py-2 text-center align-top">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-brand-600"
                        aria-label={`Import row ${line.row}`}
                        checked={!out}
                        onChange={(e) => dispatch(rowExcluded({ row: line.row, excluded: !e.target.checked }))}
                      />
                    </td>
                    {GAA_CELL_FIELDS.map((f) => (
                      <CellEditor key={f} row={line.row} field={f} value={cells[line.row]?.[f] ?? ""} error={rowErrors[f]} disabled={out} />
                    ))}
                    <td className="max-w-64 px-3 py-2 align-top text-xs font-medium text-red-600">
                      {bad ? Object.entries(rowErrors).map(([f, m]) => <p key={f}>{m}</p>) : <span className="text-gray-400">-</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="px-5 py-10 text-center text-sm text-gray-500">{search ? "No rows match the search." : view === "errors" ? "No rows with errors." : "No rows."}</p>}
        </div>
        {rows.length > 0 && (
          <div className="border-t border-gray-100">
            <Pagination page={page} pageSize={perPage} total={rows.length} onPageChange={setPage} pageSizeOptions={[10, 25, 50, 100]} onPageSizeChange={setPerPage} />
          </div>
        )}
      </Card>

      <GaaAccountCheckPanel lines={debouncedLines} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-900">Validation Summary</h2>
          {topErrors.length ? (
            <div className="mt-3 flex gap-3">
              <XCircle className="size-6 shrink-0 fill-red-600 text-white" aria-hidden />
              <div className="flex-1">
                <p className="text-sm font-semibold text-red-600">Top Errors</p>
                <ol className="mt-2 space-y-1.5 text-sm text-gray-700">
                  {topErrors.map(([heading, count], i) => (
                    <li key={heading} className="flex items-center justify-between gap-3">
                      <span>
                        {i + 1}. {heading}
                      </span>
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 tabular-nums">{formatNumber(count)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <p className="mt-3 flex items-center gap-2 text-sm text-green-700">
              <CheckCircle2 className="size-5" aria-hidden /> No errors found.
            </p>
          )}
        </Card>
        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-900">Actions</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
            <Button variant="outline" className="h-11" onClick={() => dispatch(wizardReset())}>
              <ArrowLeft className="size-4" /> Back to Upload
            </Button>
            <Button variant="outline" className="h-11" onClick={downloadErrors} disabled={!errorRows.length}>
              <Download className="size-4" /> Download Error Report
            </Button>
            <Button className="h-11" onClick={() => dispatch(stepChanged("map"))} disabled={included === 0}>
              Proceed to Mapping <ChevronRight className="size-4" />
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function CellEditor({ row, field, value, error, disabled }: { row: number; field: GaaCellField; value: string; error?: string; disabled?: boolean }) {
  const dispatch = useAppDispatch();
  const [editing, setEditing] = useState(false);
  const wide = field === "organization_name" || field === "uacs_object_description" || field === "program_name" || field === "remarks";
  const amount = field === "amount";
  // Amounts read as pesos (20,000,000.00) except while being typed; the backend drops the commas.
  const shown = amount && !editing ? formatAmountCell(value) : (value ?? "");
  return (
    <td className="px-2 py-1.5 align-top">
      <Input
        aria-label={`Row ${row} ${GAA_CELL_HEADINGS[field].heading}`}
        title={error}
        value={shown}
        inputMode={amount ? "decimal" : undefined}
        onFocus={amount ? () => setEditing(true) : undefined}
        onBlur={amount ? () => setEditing(false) : undefined}
        disabled={disabled}
        invalid={!!error}
        onChange={(e) => dispatch(cellEdited({ row, field, value: e.target.value }))}
        className={cn("h-8 px-2 text-[13px]", wide ? "min-w-44" : "min-w-24", amount && "min-w-36 text-right tabular-nums")}
      />
    </td>
  );
}
