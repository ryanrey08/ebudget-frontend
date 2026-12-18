"use client";

import { useState } from "react";
import { ArrowLeft, CheckCircle2, ChevronRight, Info, Settings } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { MobileCardList } from "@/components/tables/MobileCardList";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage, isApiError } from "@/lib/api/error-handler";
import { cn } from "@/lib/utils/cn";
import { formatNumber } from "@/lib/utils/format";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { useSubmitGaaImportMutation } from "../../services/appropriationLinesApi";
import { configChanged, importErrorsReceived, importQueued, selectGaaWizard, stepChanged, type GaaWizardState } from "../../state/gaaWizardSlice";
import { cellsForSubmit, formatAmountCell } from "../../gaa/cells";
import { APPROPRIATION_LEVELS, GAA_CELL_FIELDS, GAA_CELL_HEADINGS, type AppropriationLevel, type GaaCellField, type GaaImportInput } from "../../types/lines";

const CONFIG_FIELDS = ["level", "legal_reference", "title", "effectivity_date", "expiry_date", "source_name", "lines"];

/** Step 3 (Canva p.5): the template's fixed column mapping, the import settings and a preview of what will be imported. */
export function GaaConfigureStep() {
  const dispatch = useAppDispatch();
  const notify = useNotify();
  const { report, cells, excluded, config, fileName } = useAppSelector(selectGaaWizard);
  const [submit, { isLoading }] = useSubmitGaaImportMutation();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [selected, setSelected] = useState<GaaCellField>("uacs_object_code");
  const [previewPage, setPreviewPage] = useState(1);
  if (!report) return null;

  const excludedSet = new Set(excluded);
  const lines = report.lines.filter((l) => !excludedSet.has(l.row)).map((l) => ({ row: l.row, cells: cellsForSubmit(cells[l.row] ?? l.cells) }));

  const run = async () => {
    const local: Record<string, string> = {};
    if (config.expiry_date && !config.effectivity_date) local.effectivity_date = "Needed when an expiry date is set.";
    if (config.expiry_date && config.effectivity_date && config.expiry_date < config.effectivity_date) local.expiry_date = "Must be on or after the effectivity date.";
    if (Object.keys(local).length) return setErrors(local);
    setErrors({});
    setGeneral("");
    const input: GaaImportInput = {
      level: config.level,
      legal_reference: config.legal_reference.trim() || null,
      title: config.title.trim() || null,
      effectivity_date: config.effectivity_date || null,
      expiry_date: config.expiry_date || null,
      source_name: fileName,
      lines,
    };
    try {
      const queued = await submit(input).unwrap();
      dispatch(importQueued(queued.id));
      notify("info", "Import queued", `${formatNumber(lines.length)} lines`);
    } catch (err) {
      if (isApiError(err) && err.status === 422 && err.fieldErrors) {
        // Keys are lines.{position}.cells.{field}, position in the order sent.
        const perRow: GaaWizardState["importErrors"] = {};
        const top: Record<string, string> = {};
        for (const [key, message] of Object.entries(err.fieldErrors)) {
          const m = /^lines\.(\d+)(?:\.cells\.([a-z_]+)|\.(row|cells))?/.exec(key);
          if (m) {
            const row = lines[Number(m[1])]?.row;
            if (row !== undefined) perRow[row] = { ...perRow[row], [m[2] ?? "row"]: message };
          } else if (CONFIG_FIELDS.includes(key)) top[key] = message;
          else top[key] = message;
        }
        if (Object.keys(perRow).length) {
          dispatch(importErrorsReceived(perRow));
          notify("error", "Some lines can't be imported", `${Object.keys(perRow).length} row(s) need corrections. Nothing was saved.`);
          return;
        }
        setErrors(top);
        setGeneral(top.lines ?? getErrorMessage(err));
      } else setGeneral(getErrorMessage(err));
    }
  };

  const first = report.lines.find((l) => !excludedSet.has(l.row));
  const sample = first ? (cells[first.row] ?? first.cells) : {};
  const fiscalYear = first?.fiscal_year ?? sample.fiscal_year ?? "—";
  const info = GAA_CELL_HEADINGS[selected];
  const previewRows = lines.slice((previewPage - 1) * 5, previewPage * 5);

  return (
    <div className="space-y-5">
      {general && <FormAlert>{general}</FormAlert>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="overflow-hidden">
          <div className="p-4 pb-3 sm:p-5 sm:pb-3">
            <h2 className="text-lg font-semibold text-gray-900">Column Mapping</h2>
            <p className="text-sm text-gray-500">The eBudget GAA template has fixed columns. Each column of your file maps to the eBudget field below.</p>
            <div className="mt-3">
              <FormAlert tone="success">All required fields are mapped. You may proceed to import.</FormAlert>
            </div>
          </div>
          <MobileCardList
            label="Column mapping"
            className="border-t border-gray-100"
            rows={[...GAA_CELL_FIELDS]}
            rowKey={(f) => f}
            title={(f) => (
              <span className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-50 text-xs font-bold text-brand-700">{GAA_CELL_HEADINGS[f].column}</span>
                {GAA_CELL_HEADINGS[f].heading}
              </span>
            )}
            badge={(f) => (GAA_CELL_HEADINGS[f].required ? <span className="text-xs font-semibold text-brand-600">Required</span> : <span className="text-xs text-gray-400">Optional</span>)}
            fields={(f) => [
              { label: "eBudget Field", value: EBUDGET_FIELD[f] },
              { label: "Data Type", value: f === "amount" ? "Number" : "Text" },
              { label: "Sample Data", value: (f === "amount" ? formatAmountCell(sample[f]) : sample[f]) || "-", wide: true },
            ]}
          />
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-y border-gray-100 bg-gray-50 text-left text-gray-700">
                  <th className="px-5 py-2.5 font-semibold">Excel Column (From File)</th>
                  <th className="px-3 py-2.5 font-semibold">Sample Data</th>
                  <th className="px-3 py-2.5 font-semibold">Map to eBudget Field</th>
                  <th className="px-3 py-2.5 font-semibold">Data Type</th>
                  <th className="px-5 py-2.5 text-center font-semibold">Required</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {GAA_CELL_FIELDS.map((f) => {
                  const h = GAA_CELL_HEADINGS[f];
                  const value = sample[f];
                  return (
                    <tr key={f} onClick={() => setSelected(f)} className={cn("cursor-pointer hover:bg-gray-50", selected === f && "bg-brand-50/50")}>
                      <td className="px-5 py-2">
                        <span className="flex items-center gap-3">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-50 text-xs font-bold text-brand-700">{h.column}</span>
                          <span className="text-gray-900">{h.heading}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 text-gray-700">{f === "amount" ? formatAmountCell(value) || "-" : value || "-"}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex h-8 min-w-44 items-center rounded-md border border-gray-200 bg-white px-3 text-gray-800">{EBUDGET_FIELD[f]}</span>
                      </td>
                      <td className="px-3 py-2 text-gray-500">{f === "amount" ? "Number" : "Text"}</td>
                      <td className="px-5 py-2 text-center">
                        <CheckCircle2 className={cn("mx-auto size-5 text-white", h.required ? "fill-brand-600" : "fill-gray-300")} aria-label={h.required ? "Required" : "Optional"} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <Settings className="size-5" aria-hidden /> Import Settings
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">These apply to all {formatNumber(lines.length)} lines. The import saves every line or none.</p>
            <div className="mt-4 space-y-3">
              <FormField label="Fiscal Year" htmlFor="gaa-fy" hint="Read from the file's Fiscal Year column.">
                <Input id="gaa-fy" value={String(fiscalYear)} disabled />
              </FormField>
              <FormField label="Appropriation Level" htmlFor="gaa-level" error={errors.level} required>
                <Select id="gaa-level" value={config.level} onChange={(e) => dispatch(configChanged({ level: e.target.value as AppropriationLevel }))} options={APPROPRIATION_LEVELS} />
              </FormField>
              <FormField label="Legal Reference" htmlFor="gaa-legal" error={errors.legal_reference} hint="e.g. R.A. No. 12116. Lines are unique per law.">
                <Input id="gaa-legal" maxLength={255} value={config.legal_reference} onChange={(e) => dispatch(configChanged({ legal_reference: e.target.value }))} />
              </FormField>
              <FormField label="Title" htmlFor="gaa-title" error={errors.title}>
                <Input id="gaa-title" maxLength={255} value={config.title} onChange={(e) => dispatch(configChanged({ title: e.target.value }))} placeholder="e.g. GAA FY 2026" />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                <FormField label="Effectivity Date" htmlFor="gaa-eff" error={errors.effectivity_date} hint="Empty: the fiscal year's start.">
                  <Input id="gaa-eff" type="date" value={config.effectivity_date} onChange={(e) => dispatch(configChanged({ effectivity_date: e.target.value }))} />
                </FormField>
                <FormField label="Expiry Date" htmlFor="gaa-exp" error={errors.expiry_date} hint="Empty: open-ended.">
                  <Input id="gaa-exp" type="date" value={config.expiry_date} onChange={(e) => dispatch(configChanged({ expiry_date: e.target.value }))} />
                </FormField>
              </div>
              <FormField label="Data Sheet" htmlFor="gaa-sheet">
                <Input id="gaa-sheet" value="GAA Upload" disabled />
              </FormField>
            </div>
          </Card>

          <Card className="hidden p-5 md:block">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <Info className="size-5" aria-hidden /> Field Information
            </h2>
            <dl className="mt-3 divide-y divide-gray-100 text-sm">
              <InfoRow label="eBudget Field" value={<span className="rounded bg-gray-100 px-2 py-0.5">{EBUDGET_FIELD[selected]}</span>} />
              <InfoRow label="Excel Column" value={`${info.column} · ${info.heading}`} />
              <InfoRow label="Data Type" value={selected === "amount" ? "Number (pesos, up to 2 decimals)" : "Text"} />
              <InfoRow label="Required" value={<span className={cn("rounded px-2 py-0.5 text-xs font-semibold", info.required ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-700")}>{info.required ? "Yes" : "No"}</span>} />
              <InfoRow label="Example" value={(selected === "amount" ? formatAmountCell(sample[selected]) : sample[selected]) || "—"} />
            </dl>
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="p-4 pb-3 sm:p-5 sm:pb-3">
          <h2 className="text-lg font-semibold text-gray-900">Data Preview</h2>
          <p className="text-sm text-gray-500">This is a preview of your data after mapping. Please review before importing.</p>
        </div>
        <MobileCardList
          label="Data preview"
          className="border-t border-gray-100"
          rows={previewRows}
          rowKey={(l) => l.row}
          title={(l) => l.cells.uacs_object_description ?? l.cells.uacs_object_code ?? `Row ${l.row}`}
          badge={(l) => <span className="text-sm font-semibold whitespace-nowrap text-gray-900 tabular-nums">{formatAmountCell(l.cells.amount) || "-"}</span>}
          fields={(l) => [
            { label: "Organization", value: [l.cells.organization_code, l.cells.organization_name].filter(Boolean).join(" · ") || "-", wide: true },
            { label: "UACS Code", value: l.cells.uacs_object_code ?? "-" },
            { label: "Fund Source", value: l.cells.fund_source_code ?? "-" },
            { label: "Allotment Class", value: l.cells.allotment_class ?? "-" },
            { label: "Row in file", value: l.row },
            { label: "Program/Activity", value: l.cells.program_name ?? "-", wide: true },
          ]}
        />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50 text-left text-gray-700">
                {["#", "Organization Code", "Organization/Office", "UACS Code", "Description", "Appropriation", "Fund Source", "Allotment Class", "Program/Activity", "Remarks"].map((h) => (
                  <th key={h} className={cn("px-3 py-2.5 font-semibold whitespace-nowrap first:pl-5", h === "Appropriation" && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {previewRows.map((l, i) => (
                <tr key={l.row}>
                  <td className="px-3 py-2 pl-5 text-gray-500">{(previewPage - 1) * 5 + i + 1}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{l.cells.organization_code ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.organization_name ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.uacs_object_code ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.uacs_object_description ?? "-"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatAmountCell(l.cells.amount) || "-"}</td>
                  <td className="px-3 py-2">{l.cells.fund_source_code ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.allotment_class ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.program_name ?? "-"}</td>
                  <td className="px-3 py-2">{l.cells.remarks ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {lines.length > 0 && (
          <div className="border-t border-gray-100">
            <Pagination page={previewPage} pageSize={5} total={lines.length} onPageChange={setPreviewPage} />
          </div>
        )}
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button variant="outline" className="h-11" onClick={() => dispatch(stepChanged("validate"))} disabled={isLoading}>
          <ArrowLeft className="size-4" /> Back to Validation
        </Button>
        <Button className="h-11" onClick={run} loading={isLoading} disabled={!lines.length}>
          Proceed to Import ({formatNumber(lines.length)} lines) <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** The eBudget field each template column fills. */
const EBUDGET_FIELD: Record<GaaCellField, string> = {
  fiscal_year: "Fiscal Year",
  organization_code: "Organization Code",
  organization_name: "Organization/Office",
  uacs_object_code: "UACS Code",
  uacs_object_description: "Description",
  amount: "Appropriation Amount",
  fund_source_code: "Fund Source",
  allotment_class: "Allotment Class",
  program_name: "Program/Activity",
  prexc_code: "PAP Code",
  appropriation_type: "Appropriation Type",
  remarks: "Remarks",
};

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-3 py-2">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-gray-900">{value}</dd>
    </div>
  );
}
