"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Check, FileText, FolderOpen, ListChecks, Paperclip, Plus, Save, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, fieldClasses } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { BackendRequired, MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { LookupSelect } from "@/features/master-data/components/LookupSelect";
import { useGetAllotmentRecordTotalsQuery } from "@/features/allotments/services/allotmentRecordsApi";
import { WorkflowStepper } from "@/features/allotments/components/records/WorkflowPreview";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage, isApiError } from "@/lib/api/error-handler";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { formatCurrency } from "@/lib/utils/format";
import { pesos, toPesoString } from "@/types/backend";
import { useObligationBalance } from "../records/balance";
import { useCreateObligationRecordMutation, useSubmitObligationRecordMutation, useUpdateObligationRecordMutation } from "../services/obligationRecordsApi";
import { OBLIGATION_DOCUMENT_TYPES, type ObligationDocumentType, type ObligationRecord, type ObligationRecordInput } from "../types/records";

interface ItemDraft {
  key: number;
  uacs_object_id: string;
  uacs_label: string;
  particulars: string;
  quantity: string;
  unit: string;
  unit_cost: string;
}

interface Draft {
  allotment_id: string;
  allotment_release_id: string;
  obligation_date: string;
  organization_id: string;
  organization_label: string;
  payee_name: string;
  payee_tin: string;
  payee_address: string;
  particulars: string;
  app_no: string;
  pr_no: string;
  po_no: string;
  procurement_mode: string;
  project_activity: string;
  remarks: string;
  items: ItemDraft[];
  applicable_documents: ObligationDocumentType[];
}

const UNITS = ["piece", "lot", "set", "box", "ream", "pack", "unit", "pax", "day", "month", "trip", "job", "liter", "kg"];
const MODES = [
  "Public Bidding",
  "Small Value Procurement",
  "Shopping",
  "Direct Contracting",
  "Negotiated Procurement",
  "Emergency Purchase",
  "Agency-to-Agency",
  "Not Applicable",
];

let keySeq = 0;
const emptyItem = (): ItemDraft => ({ key: ++keySeq, uacs_object_id: "", uacs_label: "", particulars: "", quantity: "1", unit: "piece", unit_cost: "" });
const today = () => new Date().toISOString().slice(0, 10);
const nil = (s: string) => (s.trim() ? s.trim() : null);
const itemAmount = (i: Pick<ItemDraft, "quantity" | "unit_cost">) => {
  const q = Number(i.quantity);
  const c = Number(i.unit_cost);
  return Number.isFinite(q) && Number.isFinite(c) ? Math.round(q * c * 100) / 100 : 0;
};

function fromRecord(o: ObligationRecord): Draft {
  return {
    allotment_id: o.allotment_id,
    allotment_release_id: o.allotment_release_id ?? "",
    obligation_date: o.obligation_date,
    organization_id: String(o.organization_id),
    organization_label: o.organization ? `${o.organization.code} – ${o.organization.name}` : "",
    payee_name: o.payee.name,
    payee_tin: o.payee.tin ?? "",
    payee_address: o.payee.address ?? "",
    particulars: o.particulars,
    app_no: o.app_no ?? "",
    pr_no: o.pr_no ?? "",
    po_no: o.po_no ?? "",
    procurement_mode: o.procurement_mode ?? "",
    project_activity: o.project_activity ?? "",
    remarks: o.remarks ?? "",
    items: (o.items ?? []).map((i) => ({
      key: ++keySeq,
      uacs_object_id: String(i.uacs_object_id),
      uacs_label: i.uacs_object ? `${i.uacs_object.code} – ${i.uacs_object.description}` : "",
      particulars: i.particulars,
      quantity: String(i.quantity),
      unit: i.unit,
      unit_cost: String(pesos(i.unit_cost)),
    })),
    applicable_documents: (o.applicable_documents ?? []).map((d) => d.document_type),
  };
}

function CardHead({ icon: Icon, title, action }: { icon: typeof FileText; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
        <Icon className="size-5 text-brand-600" aria-hidden /> {title}
      </h2>
      {action}
    </div>
  );
}

/** New Obligation and Edit Obligation (drafts and rejected ones), on POST/PATCH /obligations. */
export function ObligationForm({ existing }: { existing?: ObligationRecord }) {
  const title = existing ? `Edit ${existing.obligation_no}` : "New Obligation";
  return (
    <>
      <PageHeader
        title={title}
        description={existing ? "Update the obligation and resubmit it for approval." : "Encode a new obligation against a released allotment."}
        extraCrumbs={[existing ? "Edit" : "New Obligation"]}
      />
      <BackendRequired>
        <ObligationFormBody existing={existing} />
      </BackendRequired>
    </>
  );
}

function ObligationFormBody({ existing }: { existing?: ObligationRecord }) {
  const router = useRouter();
  const notify = useNotify();
  const fy = useBackendFiscalYear();
  const fiscalYearId = existing?.fiscal_year_id ?? fy.id;
  const allotments = useGetAllotmentRecordTotalsQuery({ fiscal_year_id: fiscalYearId }, { skip: !fiscalYearId });
  const [create] = useCreateObligationRecordMutation();
  const [update] = useUpdateObligationRecordMutation();
  const [submit] = useSubmitObligationRecordMutation();

  const [v, setV] = useState<Draft>(() =>
    existing
      ? fromRecord(existing)
      : {
          allotment_id: "",
          allotment_release_id: "",
          obligation_date: today(),
          organization_id: "",
          organization_label: "",
          payee_name: "",
          payee_tin: "",
          payee_address: "",
          particulars: "",
          app_no: "",
          pr_no: "",
          po_no: "",
          procurement_mode: "",
          project_activity: "",
          remarks: "",
          items: [emptyItem()],
          applicable_documents: ["approved_allotment"],
        },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [pending, setPending] = useState<"draft" | "submit" | null>(null);
  const [dirty, setDirty] = useState(false);
  // Once saved here, later saves PATCH the same draft (e.g. when submit failed).
  const [savedId, setSavedId] = useState<string | undefined>(existing?.id);

  const set = <K extends keyof Draft>(k: K, value: Draft[K]) => {
    setDirty(true);
    setV((p) => ({ ...p, [k]: value }));
    setErrors(({ [k]: _drop, ...rest }) => rest);
  };
  const setItem = (index: number, patch: Partial<ItemDraft>) => {
    setDirty(true);
    setV((p) => ({ ...p, items: p.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));
    setErrors((e) => {
      const next = { ...e };
      Object.keys(patch).forEach((k) => delete next[`items.${index}.${k}`]);
      delete next.items;
      return next;
    });
  };

  // Obligations charge an active or fully released allotment's released tranches.
  const options = useMemo(
    () => (allotments.data?.records ?? []).filter((a) => a.status === "active" || a.status === "fully_released" || a.id === existing?.allotment_id),
    [allotments.data, existing?.allotment_id],
  );
  const allotment = options.find((a) => a.id === v.allotment_id);
  const releases = (allotment?.releases ?? []).filter((r) => r.status === "released");
  const balance = useObligationBalance(allotment, v.allotment_release_id || null, savedId);
  const total = v.items.reduce((s, i) => s + itemAmount(i), 0);
  const remaining = allotment ? balance.available - total : null;
  const line = allotment?.appropriation;

  const validate = (forSubmit: boolean) => {
    const e: Record<string, string> = {};
    if (!v.allotment_id) e.allotment_id = "Select an allotment.";
    if (!v.obligation_date) e.obligation_date = "Enter the obligation date.";
    if (!v.organization_id) e.organization_id = "Select the responsibility center.";
    if (!v.payee_name.trim()) e.payee_name = "Enter the payee or supplier.";
    const tin = v.payee_tin.replace(/[\s-]/g, "");
    if (tin && !/^\d{9,15}$/.test(tin)) e.payee_tin = "The TIN must be 9 to 15 digits (dashes and spaces are allowed).";
    if (!v.particulars.trim()) e.particulars = "Enter the particulars.";
    if (!v.items.length) e.items = "Add at least one item.";
    if (v.items.length > 50) e.items = "An obligation has at most 50 items.";
    v.items.forEach((it, i) => {
      if (!it.uacs_object_id) e[`items.${i}.uacs_object_id`] = "Select the UACS object.";
      if (!it.particulars.trim()) e[`items.${i}.particulars`] = "Enter the description.";
      const q = Number(it.quantity);
      if (!Number.isInteger(q) || q < 1 || q > 1_000_000) e[`items.${i}.quantity`] = "A whole number from 1.";
      if (!it.unit.trim()) e[`items.${i}.unit`] = "Enter the unit.";
      if (!(Number(it.unit_cost) > 0) || !/^\d+(\.\d{1,2})?$/.test(it.unit_cost.trim())) e[`items.${i}.unit_cost`] = "More than zero, up to 2 decimals.";
    });
    if (forSubmit && remaining !== null && remaining < -0.004 && !balance.loading) {
      e.items = `The total (${formatCurrency(total)}) is more than the unobligated released balance (${formatCurrency(Math.max(0, balance.available))}).`;
    }
    return e;
  };

  const toInput = (): ObligationRecordInput => ({
    allotment_id: v.allotment_id,
    allotment_release_id: v.allotment_release_id || null,
    obligation_date: v.obligation_date,
    organization_id: Number(v.organization_id),
    payee_name: v.payee_name.trim(),
    payee_tin: nil(v.payee_tin),
    payee_address: nil(v.payee_address),
    particulars: v.particulars.trim(),
    app_no: nil(v.app_no),
    pr_no: nil(v.pr_no),
    po_no: nil(v.po_no),
    procurement_mode: nil(v.procurement_mode),
    project_activity: nil(v.project_activity),
    remarks: nil(v.remarks),
    items: v.items.map((i) => ({
      uacs_object_id: Number(i.uacs_object_id),
      particulars: i.particulars.trim(),
      quantity: Number(i.quantity),
      unit: i.unit.trim(),
      unit_cost: toPesoString(Number(i.unit_cost)),
    })),
    applicable_documents: v.applicable_documents,
  });

  const save = async (intent: "draft" | "submit") => {
    const e = validate(intent === "submit");
    setGeneral("");
    if (Object.keys(e).length) {
      setErrors(e);
      setGeneral("Check the highlighted fields.");
      return;
    }
    setErrors({});
    setPending(intent);
    let record: ObligationRecord | undefined;
    try {
      record = savedId ? await update({ id: savedId, input: toInput() }).unwrap() : await create(toInput()).unwrap();
      setSavedId(record.id);
      setDirty(false);
      if (intent === "draft") {
        notify("success", "Draft saved", record.obligation_no);
        router.push(ROUTES.obligation(record.id));
        return;
      }
      const submitted = await submit({ id: record.id }).unwrap();
      notify("success", "Submitted for approval", submitted.obligation_no);
      router.push(ROUTES.obligation(submitted.id));
    } catch (err) {
      if (isApiError(err) && err.fieldErrors) setErrors(err.fieldErrors);
      const saved = record ? ` ${record.obligation_no} was saved as a draft, but it was not submitted.` : "";
      setGeneral(`${getErrorMessage(err)}${saved}`);
    } finally {
      setPending(null);
    }
  };

  const onCancel = () => {
    if (dirty && !window.confirm("Discard your changes?")) return;
    router.push(savedId ? ROUTES.obligation(savedId) : ROUTES.obligationManagement);
  };

  if (!existing && fy.missing) return <MissingFiscalYear year={fy.year} />;
  if (fy.isLoading || allotments.isLoading) return <Skeleton className="h-[640px] w-full rounded-xl" />;

  const err = (k: string) => errors[k];
  const row = "grid grid-cols-1 gap-1.5 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:items-start sm:gap-3";
  const lbl = "pt-2 text-sm font-medium text-gray-700";
  const reqMark = <span className="text-brand-600">*</span>;
  const saving = pending !== null;
  const unknownErrors = Object.entries(errors).filter(([k]) => !/^(allotment_id|allotment_release_id|obligation_date|organization_id|payee_\w+|particulars|items.*|app_no|pr_no|po_no|procurement_mode|project_activity|remarks|applicable_documents.*)$/.test(k));

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save("submit");
      }}
    >
      {existing?.status === "rejected" && (
        <FormAlert>
          Rejected{existing.approval?.current_step ? ` at “${existing.approval.current_step.name}”` : ""}. Edit it and submit it again; the remarks are on the approval request.
        </FormAlert>
      )}
      {general && (
        <FormAlert>
          {general}
          {unknownErrors.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {unknownErrors.map(([k, m]) => (
                <li key={k}>{m}</li>
              ))}
            </ul>
          )}
        </FormAlert>
      )}
      {allotments.error && <FormAlert>Unable to load the allotments: {getErrorMessage(allotments.error)}</FormAlert>}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHead icon={FileText} title="Basic Information" />
            <div className="grid grid-cols-1 gap-x-8 gap-y-3 px-5 pb-5 lg:grid-cols-2">
              <div className="space-y-3">
                <div className={row}>
                  <label htmlFor="refNo" className={lbl}>
                    Obligation No.
                  </label>
                  <div className="flex">
                    <Input id="refNo" readOnly value={existing?.obligation_no ?? ""} placeholder="Assigned on save" className="rounded-r-none bg-gray-50" />
                    <span className="flex items-center rounded-r-lg border border-l-0 border-gray-300 bg-gray-100 px-3 text-xs whitespace-nowrap text-gray-600">Auto-generated</span>
                  </div>
                </div>
                <div className={row}>
                  <label htmlFor="obligation_date" className={lbl}>
                    Obligation Date {reqMark}
                  </label>
                  <FormField label="" htmlFor="obligation_date" error={err("obligation_date")}>
                    <Input id="obligation_date" type="date" invalid={!!err("obligation_date")} value={v.obligation_date} onChange={(e) => set("obligation_date", e.target.value)} />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="allotment_id" className={lbl}>
                    Allotment No. {reqMark}
                  </label>
                  <FormField label="" htmlFor="allotment_id" error={err("allotment_id")}>
                    <Select
                      id="allotment_id"
                      placeholder={options.length ? "Select released allotment" : "No active allotment this year"}
                      invalid={!!err("allotment_id")}
                      value={v.allotment_id}
                      onChange={(e) => {
                        // A tranche belongs to one allotment: changing it clears the tranche.
                        set("allotment_id", e.target.value);
                        set("allotment_release_id", "");
                        const a = options.find((x) => x.id === e.target.value);
                        if (a?.appropriation?.organization && !v.organization_id) {
                          set("organization_id", String(a.appropriation.organization.id));
                          set("organization_label", `${a.appropriation.organization.code} – ${a.appropriation.organization.name}`);
                        }
                      }}
                      options={options.map((a) => ({
                        value: a.id,
                        label: `${a.allotment_no} · ${a.appropriation?.allotment_class?.registry_code ?? ""} · ${a.appropriation?.prexc_item?.description ?? a.purpose}`,
                      }))}
                    />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="clsDisplay" className={lbl}>
                    Allotment Class
                  </label>
                  <Input
                    id="clsDisplay"
                    readOnly
                    value={line?.allotment_class ? `${line.allotment_class.registry_code} - ${line.allotment_class.description}` : ""}
                    placeholder="—"
                    className="bg-gray-100 text-gray-600"
                  />
                </div>
                <div className={row}>
                  <label htmlFor="allotment_release_id" className={lbl}>
                    Tranche
                  </label>
                  <FormField label="" htmlFor="allotment_release_id" error={err("allotment_release_id")}>
                    <Select
                      id="allotment_release_id"
                      disabled={!allotment}
                      invalid={!!err("allotment_release_id")}
                      value={v.allotment_release_id}
                      onChange={(e) => set("allotment_release_id", e.target.value)}
                      options={[
                        { value: "", label: "Whole allotment (any released tranche)" },
                        ...releases.map((r) => ({ value: r.id, label: `${r.tranche_label} · ${formatCurrency(pesos(r.amount))}` })),
                      ]}
                    />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="fundDisplay" className={lbl}>
                    Fund Source
                  </label>
                  <Input
                    id="fundDisplay"
                    readOnly
                    value={line?.fund_source ? `${line.fund_source.code} - ${line.fund_source.description}` : ""}
                    placeholder="—"
                    className="bg-gray-100 text-gray-600"
                  />
                </div>
              </div>
              <div className="space-y-3">
                <div className={row}>
                  <label htmlFor="organization_id" className={lbl}>
                    Responsibility Center {reqMark}
                  </label>
                  <FormField label="" htmlFor="organization_id" error={err("organization_id")}>
                    <LookupSelect
                      id="organization_id"
                      kind="organization"
                      value={v.organization_id}
                      current={v.organization_id ? { value: v.organization_id, label: v.organization_label } : null}
                      invalid={!!err("organization_id")}
                      placeholder="Select responsibility center"
                      onChange={(value, label) => {
                        set("organization_id", value);
                        set("organization_label", label);
                      }}
                    />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="payee_name" className={lbl}>
                    Payee/Supplier {reqMark}
                  </label>
                  <FormField label="" htmlFor="payee_name" error={err("payee_name")}>
                    <Input id="payee_name" maxLength={255} invalid={!!err("payee_name")} value={v.payee_name} onChange={(e) => set("payee_name", e.target.value)} />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="payee_tin" className={lbl}>
                    TIN
                  </label>
                  <FormField label="" htmlFor="payee_tin" error={err("payee_tin")}>
                    <Input id="payee_tin" inputMode="numeric" placeholder="000-000-000-000" maxLength={20} invalid={!!err("payee_tin")} value={v.payee_tin} onChange={(e) => set("payee_tin", e.target.value)} />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="payee_address" className={lbl}>
                    Address
                  </label>
                  <FormField label="" htmlFor="payee_address" error={err("payee_address")}>
                    <Textarea id="payee_address" rows={2} className="min-h-16" maxLength={500} value={v.payee_address} onChange={(e) => set("payee_address", e.target.value)} />
                  </FormField>
                </div>
                <div className={row}>
                  <label htmlFor="particulars" className={lbl}>
                    Particulars {reqMark}
                  </label>
                  <FormField label="" htmlFor="particulars" error={err("particulars")}>
                    <Textarea id="particulars" rows={2} className="min-h-16" maxLength={1000} invalid={!!err("particulars")} value={v.particulars} onChange={(e) => set("particulars", e.target.value)} />
                  </FormField>
                </div>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHead
              icon={ListChecks}
              title="Obligation Details"
              action={
                <Button variant="outline" size="sm" disabled={v.items.length >= 50} onClick={() => set("items", [...v.items, emptyItem()])}>
                  <Plus className="size-4" /> Add Item
                </Button>
              }
            />
            {err("items") && (
              <p className="px-5 pb-2 text-sm text-red-600" role="alert">
                {err("items")}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <caption className="sr-only">Obligation line items</caption>
                <thead>
                  <tr className="bg-gray-50 text-left text-gray-700">
                    <th scope="col" className="w-10 px-2 py-2.5 pl-5 font-semibold">
                      #
                    </th>
                    <th scope="col" className="w-64 px-2 py-2.5 font-semibold">
                      UACS Code {reqMark}
                    </th>
                    <th scope="col" className="px-2 py-2.5 font-semibold">
                      Particulars / Description {reqMark}
                    </th>
                    <th scope="col" className="w-24 px-2 py-2.5 font-semibold">
                      Quantity
                    </th>
                    <th scope="col" className="w-28 px-2 py-2.5 font-semibold">
                      Unit
                    </th>
                    <th scope="col" className="w-32 px-2 py-2.5 font-semibold">
                      Unit Cost (₱)
                    </th>
                    <th scope="col" className="w-36 px-2 py-2.5 text-right font-semibold">
                      Amount (₱)
                    </th>
                    <th scope="col" className="w-16 px-2 py-2.5 pr-5 text-center font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {v.items.map((it, i) => {
                    const e = (k: string) => err(`items.${i}.${k}`);
                    const cell = (bad?: string) => cn(fieldClasses, "h-9 px-2", !!bad && "border-red-400");
                    return (
                      <tr key={it.key} className="align-top">
                        <td className="px-2 py-2 pt-4 pl-5 text-gray-600">{i + 1}</td>
                        <td className="px-2 py-2">
                          <LookupSelect
                            id={`item-${i}-uacs`}
                            kind="uacs"
                            value={it.uacs_object_id}
                            current={it.uacs_object_id ? { value: it.uacs_object_id, label: it.uacs_label } : null}
                            invalid={!!e("uacs_object_id")}
                            placeholder="Select UACS"
                            onChange={(value, label) => setItem(i, { uacs_object_id: value, uacs_label: label })}
                          />
                          {e("uacs_object_id") && <p className="mt-1 text-xs text-red-600">{e("uacs_object_id")}</p>}
                        </td>
                        <td className="px-2 py-2">
                          <input aria-label={`Line ${i + 1} description`} maxLength={500} className={cell(e("particulars"))} value={it.particulars} onChange={(ev) => setItem(i, { particulars: ev.target.value })} />
                          {e("particulars") && <p className="mt-1 text-xs text-red-600">{e("particulars")}</p>}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`Line ${i + 1} quantity`}
                            type="number"
                            min={1}
                            step={1}
                            className={cn(cell(e("quantity")), "text-right")}
                            value={it.quantity}
                            onChange={(ev) => setItem(i, { quantity: ev.target.value })}
                          />
                          {e("quantity") && <p className="mt-1 text-xs text-red-600">{e("quantity")}</p>}
                        </td>
                        <td className="px-2 py-2">
                          <input aria-label={`Line ${i + 1} unit`} list="obligation-units" maxLength={30} className={cell(e("unit"))} value={it.unit} onChange={(ev) => setItem(i, { unit: ev.target.value })} />
                          {e("unit") && <p className="mt-1 text-xs text-red-600">{e("unit")}</p>}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label={`Line ${i + 1} unit cost`}
                            type="number"
                            min={0.01}
                            step="0.01"
                            className={cn(cell(e("unit_cost")), "text-right")}
                            value={it.unit_cost}
                            onChange={(ev) => setItem(i, { unit_cost: ev.target.value })}
                          />
                          {e("unit_cost") && <p className="mt-1 text-xs text-red-600">{e("unit_cost")}</p>}
                        </td>
                        <td className="px-2 py-2 pt-4 text-right tabular-nums">{formatCurrency(itemAmount(it)).replace("₱", "")}</td>
                        <td className="px-2 py-2 pr-5 text-center">
                          <button
                            type="button"
                            onClick={() => set("items", v.items.filter((_, j) => j !== i))}
                            disabled={v.items.length === 1}
                            className="rounded p-2 text-brand-600 hover:bg-red-50 disabled:opacity-30"
                            aria-label={`Remove line ${i + 1}`}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5} />
                    <td colSpan={3} className="bg-blue-50 px-3 py-3 pr-5">
                      <span className="flex justify-between font-semibold text-gray-900">
                        Total Amount (₱) <span className="tabular-nums">{formatCurrency(total).replace("₱", "")}</span>
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
              <datalist id="obligation-units">
                {UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </Card>
        </div>

        <aside className="min-w-0 space-y-5" aria-label="Allotment balance and applicable documents">
          <Card>
            <CardHead icon={BarChart3} title="Allotment Balance" />
            <dl className="space-y-1 px-5 pb-5 text-sm">
              {[
                ["Allotment No.", allotment?.allotment_no ?? "—"],
                ["Allotment Amount", allotment ? formatCurrency(pesos(allotment.amount)) : "—"],
                [v.allotment_release_id ? "Tranche Released" : "Released Amount", allotment ? formatCurrency(balance.released) : "—"],
                ["Other Obligations", allotment ? (balance.loading ? "…" : formatCurrency(balance.held)) : "—"],
              ].map(([k, val]) => (
                <div key={k} className="flex justify-between gap-2 py-1.5">
                  <dt className="text-gray-600">{k}</dt>
                  <dd className="font-semibold tabular-nums">{val}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-2 rounded-lg bg-blue-50 px-2 py-1.5">
                <dt className="font-medium text-blue-900">Current Obligation</dt>
                <dd className="font-bold text-blue-900 tabular-nums">{formatCurrency(total)}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-gray-600">Remaining Balance</dt>
                <dd className={cn("font-semibold tabular-nums", remaining !== null && remaining < 0 && "text-red-600")}>{remaining !== null && !balance.loading ? formatCurrency(remaining) : "—"}</dd>
              </div>
              <p className="pt-1 text-xs text-gray-500">Pending and obligated obligations hold released money. The server checks the balance again on submit.</p>
            </dl>
          </Card>
          <Card>
            <CardHead icon={Paperclip} title="Applicable Documents" />
            <fieldset className="space-y-2.5 px-5 pb-5">
              <legend className="sr-only">Applicable documents</legend>
              {OBLIGATION_DOCUMENT_TYPES.map((d) => (
                <label key={d.value} className="flex items-center gap-2.5 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    className="size-[18px] accent-blue-600"
                    checked={v.applicable_documents.includes(d.value)}
                    onChange={(e) =>
                      set("applicable_documents", e.target.checked ? [...v.applicable_documents, d.value] : v.applicable_documents.filter((x) => x !== d.value))
                    }
                  />
                  {d.label}
                </label>
              ))}
              {err("applicable_documents") && <p className="text-xs text-red-600">{err("applicable_documents")}</p>}
            </fieldset>
          </Card>
        </aside>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHead icon={FolderOpen} title="Reference Documents" />
          <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
            <FormField label="APP No." htmlFor="app_no" error={err("app_no")}>
              <Input id="app_no" maxLength={50} value={v.app_no} onChange={(e) => set("app_no", e.target.value)} />
            </FormField>
            <FormField label="PR No." htmlFor="pr_no" error={err("pr_no")}>
              <Input id="pr_no" maxLength={50} value={v.pr_no} onChange={(e) => set("pr_no", e.target.value)} />
            </FormField>
            <FormField label="PO No." htmlFor="po_no" error={err("po_no")}>
              <Input id="po_no" maxLength={50} value={v.po_no} onChange={(e) => set("po_no", e.target.value)} />
            </FormField>
            <FormField label="Mode of Procurement" htmlFor="procurement_mode" error={err("procurement_mode")}>
              <Input id="procurement_mode" list="procurement-modes" maxLength={150} value={v.procurement_mode} onChange={(e) => set("procurement_mode", e.target.value)} />
              <datalist id="procurement-modes">
                {MODES.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </FormField>
            <FormField label="Project/Activity" htmlFor="project_activity" error={err("project_activity")} className="sm:col-span-2">
              <Input id="project_activity" maxLength={255} value={v.project_activity} onChange={(e) => set("project_activity", e.target.value)} />
            </FormField>
            <FormField label="Remarks" htmlFor="remarks" error={err("remarks")} className="sm:col-span-2">
              <Textarea id="remarks" rows={2} maxLength={1000} value={v.remarks} onChange={(e) => set("remarks", e.target.value)} />
            </FormField>
          </div>
        </Card>
        <Card>
          <CardHead icon={Paperclip} title="Approval Workflow" />
          <div className="space-y-3 px-5 pb-5">
            <WorkflowStepper module="obligation_request" finalLabel="Obligated" preparedBy="You" />
            <p className="text-xs text-gray-500">Attachments (PR, PO, quotations…) are uploaded on the obligation&apos;s page once it is saved.</p>
          </div>
        </Card>
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 border-t border-gray-200 bg-surface/95 px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap justify-between gap-3">
          <Button variant="outline" size="lg" onClick={onCancel} disabled={saving}>
            <X className="size-4" /> Cancel
          </Button>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" size="lg" onClick={() => void save("draft")} loading={pending === "draft"} disabled={saving}>
              {pending !== "draft" && <Save className="size-4" />} Save as Draft
            </Button>
            <Button type="submit" size="lg" loading={pending === "submit"} disabled={saving}>
              {pending !== "submit" && <Check className="size-4" />} {existing?.status === "rejected" ? "Resubmit for Approval" : "Submit for Approval"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
