"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronUp, Circle, CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { AmountInput } from "@/components/forms/AmountInput";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { ErrorState } from "@/components/shared/ErrorState";
import { BackendRequired } from "@/components/backend/DataSourceNotice";
import { LookupSelect, type LookupKind } from "@/features/master-data/components/LookupSelect";
import { useGetAllotmentClassRecordsQuery } from "@/features/master-data/services/masterDataApi";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage, isApiError } from "@/lib/api/error-handler";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatDate } from "@/lib/utils/format";
import { pesos, toPesoString } from "@/types/backend";
import { useCreateAppropriationLineMutation, useGetAppropriationLineQuery, useUpdateAppropriationLineMutation } from "../../services/appropriationLinesApi";
import { useGetAppropriationAccountQuery, useLinkAppropriationAccountMutation, useUnlinkAppropriationAccountMutation } from "../../services/revisedCoaApi";
import type { AppropriationAccount } from "../../types/revisedCoa";
import { REGISTRY_STYLE, guessRegistry } from "../../lines/summary";
import { RevisedCoaAccountPicker, type PickedAccount } from "../revised-coa/RevisedCoaAccountPicker";
import { APPROPRIATION_LEVELS, APPROPRIATION_TYPES, type AppropriationLine, type AppropriationLineInput } from "../../types/lines";

interface Values {
  fiscal_year_id: string;
  organization_id: string;
  title: string;
  level: string;
  type: string;
  legal_reference: string;
  effectivity_date: string;
  expiry_date: string;
  prexc_item_id: string;
  uacs_object_id: string;
  fund_source_id: string;
  allotment_class_id: string;
  amount: number;
  remarks: string;
}

type RefName = "organization_id" | "prexc_item_id" | "uacs_object_id" | "fund_source_id" | "allotment_class_id";

const REFS: { name: RefName; label: string; kind: LookupKind; relation: keyof AppropriationLine }[] = [
  { name: "organization_id", label: "Organization/Office", kind: "organization", relation: "organization" },
  { name: "prexc_item_id", label: "Program/Activity (PAP)", kind: "prexc", relation: "prexc_item" },
  { name: "uacs_object_id", label: "UACS Code", kind: "uacs", relation: "uacs_object" },
  { name: "fund_source_id", label: "Fund Source", kind: "fund", relation: "fund_source" },
  { name: "allotment_class_id", label: "Allotment Class", kind: "class", relation: "allotment_class" },
];

/** Changing these on a line with an allotment answers 409 appropriation_allotted. */
const LOCKED_WHEN_ALLOTTED: (keyof Values)[] = ["fiscal_year_id", "organization_id", "prexc_item_id", "uacs_object_id", "fund_source_id", "allotment_class_id"];

function fromLine(l: AppropriationLine): Values {
  return {
    fiscal_year_id: l.fiscal_year_id,
    organization_id: String(l.organization_id),
    title: l.title ?? "",
    level: l.level,
    type: l.type,
    legal_reference: l.legal_reference ?? "",
    effectivity_date: l.effectivity_date,
    expiry_date: l.expiry_date ?? "",
    prexc_item_id: String(l.prexc_item_id),
    uacs_object_id: String(l.uacs_object_id),
    fund_source_id: String(l.fund_source_id),
    allotment_class_id: String(l.allotment_class_id),
    amount: pesos(l.amount),
    remarks: l.remarks ?? "",
  };
}

export function AppropriationLineFormView({ lineId }: { lineId?: number }) {
  return (
    <>
      <PageHeader
        title={lineId ? "Edit Appropriation" : "New Appropriation"}
        description={lineId ? "Update this budget appropriation." : "Create a new budget appropriation based on the General Appropriations Act (GAA)."}
        extraCrumbs={[lineId ? "Edit" : "New"]}
      />
      <BackendRequired>{lineId ? <EditLine id={lineId} /> : <LineForm />}</BackendRequired>
    </>
  );
}

function EditLine({ id }: { id: number }) {
  const line = useGetAppropriationLineQuery(id);
  // The account link is optional: if it can't be read the line still edits.
  const account = useGetAppropriationAccountQuery(id);
  if (line.error) return <ErrorState error={line.error} onRetry={line.refetch} />;
  if (!line.data || account.isLoading) return <Skeleton className="h-96 w-full" />;
  return <LineForm line={line.data} account={account.data ?? null} />;
}

function linkedAccount(account: AppropriationAccount | null | undefined): PickedAccount | null {
  const link = account?.link;
  return link ? { rcaAccountId: link.rca_account_id, label: `${link.uacs_code} · ${link.account_title}` } : null;
}

function LineForm({ line, account: savedAccount }: { line?: AppropriationLine; account?: AppropriationAccount | null }) {
  const router = useRouter();
  const notify = useNotify();
  const fy = useBackendFiscalYear();
  const [create, createState] = useCreateAppropriationLineMutation();
  const [update, updateState] = useUpdateAppropriationLineMutation();
  const [linkAccount, linkState] = useLinkAppropriationAccountMutation();
  const [unlinkAccount, unlinkState] = useUnlinkAppropriationAccountMutation();
  const busy = createState.isLoading || updateState.isLoading || linkState.isLoading || unlinkState.isLoading;
  const initialAccount = useMemo(() => linkedAccount(savedAccount), [savedAccount]);
  const [account, setAccount] = useState<PickedAccount | null>(initialAccount);
  const [uacsLabel, setUacsLabel] = useState<{ value: string; label: string } | null>(null);
  const classes = useGetAllotmentClassRecordsQuery({ per_page: 100 });
  /** Labels of the chosen references, for the summary panel. */
  const [labels, setLabels] = useState<Partial<Record<RefName, string>>>(() => {
    if (!line) return {};
    const out: Partial<Record<RefName, string>> = {};
    for (const r of REFS) {
      const rel = line[r.relation] as { code: string; name?: string; description?: string } | undefined;
      if (rel) out[r.name] = `${rel.code} – ${rel.name ?? rel.description ?? ""}`;
    }
    return out;
  });
  const initial = useMemo<Values>(
    () =>
      line
        ? fromLine(line)
        : {
            fiscal_year_id: "",
            organization_id: "",
            title: "",
            level: "agency",
            type: "gaa",
            legal_reference: "",
            effectivity_date: "",
            expiry_date: "",
            prexc_item_id: "",
            uacs_object_id: "",
            fund_source_id: "",
            allotment_class_id: "",
            amount: Number.NaN,
            remarks: "",
          },
    [line],
  );
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const allotted = !!line && pesos(line.allotted_amount) > 0;
  const openYears = fy.all.filter((y) => y.status === "open" || y.id === line?.fiscal_year_id);

  // New line: start in the header's fiscal year with its period.
  useEffect(() => {
    if (line || values.fiscal_year_id || !fy.record) return;
    setValues((v) => ({ ...v, fiscal_year_id: fy.record!.id, effectivity_date: fy.record!.start_date, expiry_date: fy.record!.end_date }));
  }, [fy.record, line, values.fiscal_year_id]);

  const set = <K extends keyof Values>(name: K, value: Values[K]) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors(({ [name]: _drop, ...rest }) => rest);
  };

  /** Choosing an account sets the line's UACS object to the one it matches. */
  const pickAccount = (picked: PickedAccount | null) => {
    setAccount(picked);
    setErrors(({ rca_account_id: _drop, ...rest }) => rest);
    if (picked?.uacsObjectId && String(picked.uacsObjectId) !== values.uacs_object_id) {
      set("uacs_object_id", String(picked.uacsObjectId));
      setUacsLabel({ value: String(picked.uacsObjectId), label: picked.uacsObjectLabel ?? "" });
      setLabels((l) => ({ ...l, uacs_object_id: picked.uacsObjectLabel ?? "" }));
    }
  };

  /** Another UACS object no longer fits the chosen account. */
  const pickUacsObject = (value: string) => {
    set("uacs_object_id", value);
    if (account && String(account.uacsObjectId ?? "") !== value) setAccount(null);
  };

  /** Saves the account link when it changed. Returns false (and says why) when the backend refused it. */
  const saveAccount = async (appropriationId: number): Promise<boolean> => {
    if ((account?.rcaAccountId ?? null) === (initialAccount?.rcaAccountId ?? null)) return true;
    try {
      if (account) await linkAccount({ appropriationId, rcaAccountId: account.rcaAccountId }).unwrap();
      else await unlinkAccount(appropriationId).unwrap();
      return true;
    } catch (err) {
      notify("warning", "Saved, but the Revised COA account wasn't updated", getErrorMessage(err));
      return false;
    }
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    const required: (keyof Values)[] = ["fiscal_year_id", "organization_id", "level", "type", "effectivity_date", "prexc_item_id", "uacs_object_id", "fund_source_id", "allotment_class_id"];
    for (const k of required) if (!String(values[k] ?? "").trim()) e[k] = "Required.";
    if (!Number.isFinite(values.amount)) e.amount = "Enter the amount.";
    else if (values.amount <= 0) e.amount = "The amount must be more than zero.";
    else if (!/^\d{1,15}(\.\d{1,2})?$/.test(String(values.amount))) e.amount = "Up to 15 digits and 2 decimals.";
    if (values.expiry_date && values.effectivity_date && values.expiry_date < values.effectivity_date) e.expiry_date = "The expiry date must be on or after the effectivity date.";
    if (values.title.length > 255) e.title = "At most 255 characters.";
    if (values.legal_reference.length > 255) e.legal_reference = "At most 255 characters.";
    if (values.remarks.length > 1000) e.remarks = "At most 1000 characters.";
    return e;
  };

  const toInput = (): AppropriationLineInput => {
    const all: AppropriationLineInput = {
      fiscal_year_id: values.fiscal_year_id,
      organization_id: Number(values.organization_id),
      title: values.title.trim() || null,
      level: values.level as AppropriationLineInput["level"],
      type: values.type as AppropriationLineInput["type"],
      legal_reference: values.legal_reference.trim() || null,
      effectivity_date: values.effectivity_date,
      expiry_date: values.expiry_date || null,
      prexc_item_id: Number(values.prexc_item_id),
      uacs_object_id: Number(values.uacs_object_id),
      fund_source_id: Number(values.fund_source_id),
      allotment_class_id: Number(values.allotment_class_id),
      amount: toPesoString(values.amount),
      remarks: values.remarks.trim() || null,
    };
    if (!line) return all;
    // PATCH: send only what changed.
    const before = fromLine(line);
    const changed: AppropriationLineInput = {};
    for (const key of Object.keys(all) as (keyof AppropriationLineInput)[]) {
      const a = key === "amount" ? values.amount : values[key as keyof Values];
      const b = key === "amount" ? before.amount : before[key as keyof Values];
      if (String(a).trim() !== String(b).trim()) (changed as Record<string, unknown>)[key] = all[key];
    }
    return changed;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local = validate();
    if (Object.keys(local).length) return setErrors(local);
    setGeneral("");
    try {
      if (line) {
        const input = toInput();
        if (Object.keys(input).length) {
          const saved = await update({ id: line.id, input }).unwrap();
          notify("success", "Appropriation updated", saved.appropriation_no);
        }
        if (!(await saveAccount(line.id))) return router.push(ROUTES.editAppropriation(line.id));
      } else {
        const saved = await create(toInput()).unwrap();
        notify("success", "Appropriation created", saved.appropriation_no);
        if (!(await saveAccount(saved.id))) return router.push(ROUTES.editAppropriation(saved.id));
      }
      router.push(ROUTES.appropriations);
    } catch (err) {
      if (isApiError(err) && err.fieldErrors) setErrors(err.fieldErrors);
      if (!(isApiError(err) && err.fieldErrors)) setGeneral(getErrorMessage(err));
    }
  };

  const refField = (name: RefName) => {
    const r = REFS.find((x) => x.name === name)!;
    const rel = line?.[r.relation] as { id: number; code: string; name?: string; description?: string } | undefined;
    const current = name === "uacs_object_id" && uacsLabel && uacsLabel.value === values.uacs_object_id ? uacsLabel : rel ? { value: String(rel.id), label: `${rel.code} – ${rel.name ?? rel.description ?? ""}` } : null;
    return (
      <FormField key={name} label={r.label} htmlFor={name} error={errors[name]} required>
        <LookupSelect
          id={name}
          kind={r.kind}
          value={String(values[name])}
          onChange={(v, label) => {
            setLabels((l) => ({ ...l, [name]: label }));
            if (name === "uacs_object_id") pickUacsObject(v);
            else set(name, v as never);
          }}
          invalid={!!errors[name]}
          disabled={allotted && LOCKED_WHEN_ALLOTTED.includes(name)}
          current={current}
        />
      </FormField>
    );
  };

  const has = (k: keyof Values) => !!String(values[k] ?? "").trim();
  const amountOk = Number.isFinite(values.amount) && values.amount > 0;
  const sections = [
    { title: "General Information", done: has("fiscal_year_id") && has("type") && has("organization_id") && has("prexc_item_id") },
    { title: "Budget Details", done: has("uacs_object_id") && has("fund_source_id") && has("allotment_class_id") && amountOk },
    { title: "Additional Details", done: has("level") && has("effectivity_date") && !(values.expiry_date && values.expiry_date < values.effectivity_date) },
  ];
  const allDone = sections.every((s) => s.done);
  const classRecord = classes.data?.items.find((c) => String(c.id) === values.allotment_class_id);
  const classCode = classRecord?.registry_code ?? guessRegistry(labelCode(labels.allotment_class_id));
  const yearName = fy.all.find((y) => y.id === values.fiscal_year_id)?.name;

  return (
    <form onSubmit={submit} noValidate className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      <div className="min-w-0 space-y-5">
        {general && <FormAlert>{general}</FormAlert>}
        {fy.missing && !line && <FormAlert tone="info">FY {fy.year} doesn&apos;t exist in the backend yet. Add it under Master Data → Fiscal Years.</FormAlert>}
        {allotted && (
          <FormAlert tone="info">
            This line has allotment {line?.allotment?.allotment_no} ({formatCurrency(pesos(line?.allotted_amount))}). Its fiscal year, organization and codes can&apos;t change, and the
            amount can&apos;t go below what is allotted. Title, GAA reference, period and remarks can still change.
          </FormAlert>
        )}

        <Section n={1} title="General Information">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[12rem_minmax(0,1fr)_minmax(0,16rem)]">
            <FormField label="Fiscal Year" htmlFor="fiscal_year_id" error={errors.fiscal_year_id} required hint="Only open years can take lines.">
              <Select
                id="fiscal_year_id"
                value={values.fiscal_year_id}
                disabled={allotted}
                onChange={(e) => set("fiscal_year_id", e.target.value)}
                placeholder="Select…"
                invalid={!!errors.fiscal_year_id}
                options={openYears.map((y) => ({ value: y.id, label: `${y.name}${y.status !== "open" ? ` (${y.status})` : ""}` }))}
              />
            </FormField>
            <FormField label="Appropriation Title" htmlFor="title" error={errors.title}>
              <Input id="title" maxLength={255} value={values.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Salaries and Wages - Permanent" />
            </FormField>
            <fieldset className="md:col-span-2 xl:col-span-1 xl:row-span-2">
              <legend className="mb-1.5 text-sm font-medium text-gray-700">
                Type <span className="text-brand-600">*</span>
              </legend>
              <div className="space-y-2">
                {APPROPRIATION_TYPES.map((x) => (
                  <label key={x.value} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                    <input type="radio" name="type" value={x.value} checked={values.type === x.value} onChange={() => set("type", x.value)} className="size-4 accent-brand-600" />
                    {x.label}
                  </label>
                ))}
              </div>
              {errors.type && <p className="mt-1 text-xs text-red-600">{errors.type}</p>}
            </fieldset>
            <div className="md:col-span-2 xl:col-span-2 grid gap-4 md:grid-cols-2">
              {refField("organization_id")}
              {refField("prexc_item_id")}
            </div>
          </div>
        </Section>

        <Section n={2} title="Budget Details">
          <div className="grid gap-4 md:grid-cols-2">
            {refField("uacs_object_id")}
            {refField("fund_source_id")}
            <FormField label="Appropriation Amount" htmlFor="amount" error={errors.amount} required hint={allotted ? `At least ${formatCurrency(pesos(line?.allotted_amount))} (allotted).` : "Pesos, up to 2 decimals."}>
              <AmountInput id="amount" value={values.amount} onChange={(n) => set("amount", n)} invalid={!!errors.amount} />
            </FormField>
            <div className="space-y-2">
              {refField("allotment_class_id")}
              {classRecord && (
                <div className="flex gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="block font-medium">
                      {classRecord.registry_code} - {classRecord.description}
                    </span>
                    {classRecord.registry_label}
                  </span>
                </div>
              )}
            </div>
            <FormField
              label="Revised COA account"
              htmlFor="rca_account_id"
              error={errors.rca_account_id}
              className="md:col-span-2"
              hint={allotted ? "Only accounts with this line's UACS code." : "Optional. Choosing an account sets the UACS code above to the one with the same code and title."}
            >
              <RevisedCoaAccountPicker id="rca_account_id" value={account} onChange={pickAccount} uacsCode={allotted ? line?.uacs_object?.code : undefined} invalid={!!errors.rca_account_id} />
            </FormField>
          </div>
        </Section>

        <Section n={3} title="Additional Details">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <FormField label="Appropriation Level" htmlFor="level" error={errors.level} required>
              <Select id="level" value={values.level} onChange={(e) => set("level", e.target.value)} options={APPROPRIATION_LEVELS} />
            </FormField>
            <FormField label="GAA Reference" htmlFor="legal_reference" error={errors.legal_reference}>
              <Input id="legal_reference" maxLength={255} value={values.legal_reference} onChange={(e) => set("legal_reference", e.target.value)} placeholder="e.g. GAA FY 2026 - Page 125" />
            </FormField>
            <FormField label="Remarks" htmlFor="remarks" error={errors.remarks} className="md:col-span-2 xl:col-span-1 xl:row-span-2">
              <Textarea id="remarks" rows={4} maxLength={1000} value={values.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="Enter remarks (optional)…" />
              <p className="mt-1 text-right text-xs text-gray-400">{values.remarks.length}/1000</p>
            </FormField>
            <FormField label="Effectivity Date" htmlFor="effectivity_date" error={errors.effectivity_date} required>
              <Input id="effectivity_date" type="date" value={values.effectivity_date} onChange={(e) => set("effectivity_date", e.target.value)} invalid={!!errors.effectivity_date} />
            </FormField>
            <FormField label="Expiry Date" htmlFor="expiry_date" error={errors.expiry_date} hint="Leave empty for no set end.">
              <Input id="expiry_date" type="date" value={values.expiry_date} onChange={(e) => set("expiry_date", e.target.value)} invalid={!!errors.expiry_date} />
            </FormField>
          </div>
        </Section>
      </div>

      <aside className="grid gap-5 md:grid-cols-2 md:items-start xl:sticky xl:top-4 xl:grid-cols-1">
        <Card className="p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-gray-900">Appropriation Summary</h2>
          {line && <p className="mt-0.5 text-sm text-gray-500">{line.appropriation_no}</p>}
          <dl className="mt-4 divide-y divide-gray-100 text-sm">
            <SummaryRow label="Fiscal Year" value={yearName} />
            <SummaryRow label="Organization/Office" value={twoLine(labels.organization_id)} />
            <SummaryRow label="Program/Activity" value={labelText(labels.prexc_item_id)} />
            <SummaryRow label="UACS Code" value={labelCode(labels.uacs_object_id)} />
            <SummaryRow label="Description" value={labelText(labels.uacs_object_id) ?? (values.title.trim() || undefined)} />
            <SummaryRow label="Fund Source" value={labels.fund_source_id?.replace(" – ", " - ")} />
            <SummaryRow label="Allotment Class" value={classCode ? <Badge tone={REGISTRY_STYLE[classCode].tone}>{classCode}</Badge> : labels.allotment_class_id} />
            <SummaryRow label="Appropriation Amount" value={amountOk ? <span className="text-base font-bold text-gray-900">{formatCurrency(values.amount)}</span> : undefined} />
            <SummaryRow label="Effectivity Date" value={values.effectivity_date ? formatDate(values.effectivity_date) : undefined} />
            <SummaryRow label="Expiry Date" value={values.expiry_date ? formatDate(values.expiry_date) : values.effectivity_date ? "No set end" : undefined} />
            <SummaryRow label="GAA Reference" value={values.legal_reference.trim() || undefined} />
          </dl>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-gray-900">Validation</h2>
          <div className={cn("mt-3 flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm", allDone ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800")}>
            {allDone ? <CircleCheck className="size-5 shrink-0" /> : <CircleAlert className="size-5 shrink-0" />}
            {allDone ? "All required fields are completed." : "Some required fields are still empty."}
          </div>
          <ul className="mt-3 space-y-2 text-sm text-gray-700">
            {sections.map((s) => (
              <li key={s.title} className="flex items-center gap-2">
                {s.done ? <CircleCheck className="size-5 text-green-600" aria-label="Complete" /> : <Circle className="size-5 text-gray-300" aria-label="Incomplete" />}
                {s.title}
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 md:col-span-2 xl:col-span-1 xl:grid-cols-1">
          <Link href={ROUTES.appropriations} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50">
            <X className="size-4" /> Cancel
          </Link>
          <Button type="submit" size="lg" loading={busy}>
            <Check className="size-4" /> {line ? "Save Changes" : "Create Appropriation"}
          </Button>
        </div>
      </aside>
    </form>
  );
}

/** A numbered, collapsible form section. */
function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = `section-${n}`;
  return (
    <Card>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-3 px-4 py-4 text-left sm:px-5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{n}</span>
        <span className="flex-1 text-base font-semibold text-gray-900">
          {n}. {title}
        </span>
        {open ? <ChevronUp className="size-5 text-gray-500" /> : <ChevronDown className="size-5 text-gray-500" />}
      </button>
      <div id={id} hidden={!open} className="px-4 pb-4 sm:px-5 sm:pb-5">
        {children}
      </div>
    </Card>
  );
}

function SummaryRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2.5">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-gray-900">{value ?? <span className="text-gray-400">—</span>}</dd>
    </div>
  );
}

/** "PS – Personnel Services" → "PS". */
function labelCode(label: string | undefined): string | undefined {
  return label?.split(" – ")[0]?.trim() || undefined;
}

/** "PS – Personnel Services" → "Personnel Services". */
function labelText(label: string | undefined): string | undefined {
  const i = label?.indexOf(" – ") ?? -1;
  return label && i >= 0 ? label.slice(i + 3).trim() || undefined : label || undefined;
}

/** "08 011 – Marikina Polytechnic College" as the code over the name. */
function twoLine(label: string | undefined): React.ReactNode {
  if (!label) return undefined;
  const text = labelText(label);
  return text && text !== label ? (
    <>
      {labelCode(label)}
      <span className="block text-gray-500">{text}</span>
    </>
  ) : (
    label
  );
}
