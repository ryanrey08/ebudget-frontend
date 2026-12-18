"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, FileText, Search, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormAlert } from "@/components/forms/FormAlert";
import { useCan } from "@/hooks/useCan";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage, isApiError } from "@/lib/api/error-handler";
import { cn } from "@/lib/utils/cn";
import { formatDateTime, formatFileSize } from "@/lib/utils/format";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectCurrentUser } from "@/store/slices/authSlice";
import { useValidateGaaUploadMutation } from "../../services/appropriationLinesApi";
import { reportReceived } from "../../state/gaaWizardSlice";
import { GAA_CELL_FIELDS, GAA_CELL_HEADINGS } from "../../types/lines";

const MAX_BYTES = 5 * 1024 * 1024;
const TEMPLATE = "/templates/ebudget-gaa-upload-template.xlsx";

const REQUIREMENTS = [
  "Use the eBudget GAA template format",
  "Include Appropriations, Programs/Activities and Objects of Expenditure",
  "Must contain Fund Source and Allotment Class",
  "Data on the “GAA Upload” sheet: headings on row 4, data from row 5",
  "Values only: no formulas or merged cells in data rows",
];

/** Step 1 (Canva p.3): choose the workbook, then the backend validates it (nothing is saved). */
export function GaaUploadStep() {
  const dispatch = useAppDispatch();
  const notify = useNotify();
  const user = useAppSelector(selectCurrentUser);
  const canManage = useCan("appropriations.manage");
  const [file, setFile] = useState<{ file: File; at: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [validate, { isLoading }] = useValidateGaaUploadMutation();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const choose = (f: File | undefined) => {
    setErrors([]);
    if (input.current) input.current.value = "";
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) return setErrors(["The file must be an Excel workbook (.xlsx)."]);
    if (f.size > MAX_BYTES) return setErrors(["The file can be at most 5 MB."]);
    setFile({ file: f, at: new Date().toISOString() });
  };

  const submit = async () => {
    if (!file) return;
    setErrors([]);
    try {
      const report = await validate(file.file).unwrap();
      dispatch(reportReceived({ fileName: file.file.name, report }));
      notify(report.valid ? "success" : "warning", report.valid ? "Every row is valid" : `${report.summary.invalid_rows} row(s) need corrections`, file.file.name);
    } catch (err) {
      // 422 on `file`: not the template, wrong headings, no rows… (one message per problem).
      if (isApiError(err) && err.fieldErrors?.file) setErrors(Object.values(err.fieldErrors));
      else setErrors([getErrorMessage(err)]);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="p-4 sm:p-5">
          {!canManage && (
            <div className="mb-4">
              <FormAlert tone="info">You need the appropriations.manage permission to upload GAA files.</FormAlert>
            </div>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files[0]);
            }}
            className={cn(
              "flex h-full min-h-52 flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors sm:min-h-60 sm:px-6 sm:py-10",
              dragging ? "border-brand-500 bg-brand-50" : "border-gray-300 bg-white",
            )}
          >
            <FileSpreadsheet className="mb-3 size-14 text-green-600" strokeWidth={1.5} aria-hidden />
            <p className="font-semibold text-gray-900">
              <span className="hidden sm:inline">Drag and drop your GAA file here</span>
              <span className="sm:hidden">Select your GAA file</span>
            </p>
            <p className="my-1 hidden text-sm text-gray-500 sm:block">or</p>
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={!canManage}
              className="mt-2 inline-flex h-10 w-full max-w-xs items-center justify-center gap-2 rounded-lg border border-brand-600 sm:mt-0 sm:w-auto bg-white px-6 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50"
            >
              <Upload className="size-4" /> Choose File
            </button>
            <p className="mt-4 flex flex-col gap-0.5 text-sm text-gray-500 sm:block">
              <span>Supported format: Microsoft Excel (.xlsx)</span>
              <span className="mx-2 hidden text-gray-300 sm:inline">|</span>
              <span>Maximum file size: 5 MB</span>
            </p>
          </div>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
            <FileText className="size-5" aria-hidden /> GAA File Requirements
          </h2>
          <ul className="mt-4 space-y-2.5 rounded-lg bg-blue-50/70 p-4 text-sm text-gray-700">
            {REQUIREMENTS.map((r) => (
              <li key={r} className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
          <a href={TEMPLATE} download className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 sm:w-auto px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
            <Download className="size-4" /> Download GAA Template (Excel)
          </a>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-gray-600 hover:text-gray-900">Template columns (A–L)</summary>
            <ul className="mt-2 space-y-1">
              {GAA_CELL_FIELDS.map((f) => (
                <li key={f} className="flex gap-2">
                  <span className="w-5 font-mono text-gray-400">{GAA_CELL_HEADINGS[f].column}</span>
                  <span className="text-gray-700">
                    {GAA_CELL_HEADINGS[f].heading}
                    {GAA_CELL_HEADINGS[f].required && <span className="ml-0.5 text-brand-600">*</span>}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      </div>

      {errors.length > 0 && (
        <FormAlert>
          <ul className="list-disc space-y-0.5 pl-4">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </FormAlert>
      )}

      {file && (
        <Card className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-green-200 bg-green-50/60 p-4 lg:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))_auto]">
          <div className="flex min-w-0 items-center gap-3">
            <CheckCircle2 className="size-7 shrink-0 text-green-600" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold text-green-800">File Ready to Validate</p>
              <p className="truncate text-sm text-gray-700" title={file.file.name}>
                {file.file.name} <span className="text-gray-500">({formatFileSize(file.file.size)})</span>
              </p>
            </div>
          </div>
          <Button variant="primary" size="icon" className="size-10 lg:order-last" aria-label="Remove the file" onClick={() => setFile(null)} disabled={isLoading}>
            <Trash2 className="size-4" />
          </Button>
          <div className="col-span-2 grid grid-cols-2 gap-4 border-t border-green-200 pt-3 lg:col-span-2 lg:border-t-0 lg:pt-0">
            <Fact label="Selected By" value={user?.name ?? "—"} />
            <Fact label="Date Selected" value={formatDateTime(file.at)} />
          </div>
        </Card>
      )}

      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-gray-900">GAA Data Preview</h2>
          <p className="text-sm text-gray-500">
            Click &ldquo;Validate Data&rdquo; to check the rows for errors before importing. The rows appear on the next step; validation saves nothing.
          </p>
        </div>
        <Button onClick={submit} disabled={!file || !canManage} loading={isLoading} className="w-full shrink-0 sm:w-auto">
          <Search className="size-4" /> Validate Data
        </Button>
      </Card>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 lg:border-l lg:border-green-200 lg:pl-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="truncate text-sm font-medium text-gray-900">{value}</p>
    </div>
  );
}
