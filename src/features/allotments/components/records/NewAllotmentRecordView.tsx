"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Circle, CircleAlert, CircleCheck, Info, Save, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { AmountInput } from "@/components/forms/AmountInput";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { FormSection } from "@/components/forms/FormSection";
import { BackendRequired, MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { REGISTRY_STYLE, guessRegistry } from "@/features/appropriations/lines/summary";
import { useGetAppropriationLineQuery, useGetAppropriationLinesQuery } from "@/features/appropriations/services/appropriationLinesApi";
import type { AppropriationLine } from "@/features/appropriations/types/lines";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useClickOutside } from "@/hooks/useClickOutside";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage, isApiError } from "@/lib/api/error-handler";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { formatCurrency, formatDate } from "@/lib/utils/format";
import { useAppSelector } from "@/store/hooks";
import { selectCurrentUser } from "@/store/slices/authSlice";
import { pesos, toPesoString } from "@/types/backend";
import { useAddAllotmentReleaseMutation, useCreateAllotmentRecordMutation, useSubmitAllotmentReleaseMutation } from "../../services/allotmentRecordsApi";
import type { ReleaseInput } from "../../types/records";
import { ReleaseFields, emptyRelease, validateRelease, type ReleaseValues } from "./ReleaseFields";
import { WorkflowStepper } from "./WorkflowPreview";

/** New Allotment (Canva p.10): numbered sections on the left, the line, the allotment and validation on the right. */
export function NewAllotmentRecordView() {
  return (
    <>
      <PageHeader title="New Allotment" description="Create a new allotment and tranche release based on an approved appropriation." extraCrumbs={["New Allotment"]} />
      <BackendRequired>
        <NewAllotment />
      </BackendRequired>
    </>
  );
}

function NewAllotment() {
  const params = useSearchParams();
  const fy = useBackendFiscalYear();
  const preset = Number(params.get("appropriation")) || 0;
  const presetLine = useGetAppropriationLineQuery(preset, { skip: !preset });
  const [line, setLine] = useState<AppropriationLine | null>(null);
  useEffect(() => {
    if (presetLine.data && !line) setLine(presetLine.data);
  }, [presetLine.data, line]);

  if (fy.missing && !preset) return <MissingFiscalYear year={fy.year} />;
  if (preset && presetLine.isLoading) return <Skeleton className="h-96 w-full" />;
  return <AllotmentForm key={line?.id ?? "none"} line={line} onPickLine={setLine} fiscalYearId={line?.fiscal_year_id ?? fy.id} fiscalYearName={line?.fiscal_year?.name ?? String(fy.year)} />;
}

function AllotmentForm({
  line,
  onPickLine,
  fiscalYearId,
  fiscalYearName,
}: {
  line: AppropriationLine | null;
  onPickLine: (l: AppropriationLine) => void;
  fiscalYearId?: string;
  fiscalYearName: string;
}) {
  const router = useRouter();
  const notify = useNotify();
  const user = useAppSelector(selectCurrentUser);
  const existing = line?.allotment ?? null;
  const [create, createState] = useCreateAllotmentRecordMutation();
  const [addRelease, addState] = useAddAllotmentReleaseMutation();
  const [submitRelease, submitState] = useSubmitAllotmentReleaseMutation();
  const busy = createState.isLoading || addState.isLoading || submitState.isLoading;
  const [amount, setAmount] = useState<number>(Number.NaN);
  const [purpose, setPurpose] = useState("");
  const [release, setRelease] = useState<ReleaseValues>(emptyRelease(line?.effectivity_date ?? ""));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [open, setOpen] = useState({ 1: true, 2: true, 3: true, 4: true });
  const toggle = (n: 1 | 2 | 3 | 4) => setOpen((o) => ({ ...o, [n]: !o[n] }));

  const unallotted = pesos(line?.unallotted_amount);
  const left = existing ? pesos(existing.unreleased_amount) : Number.isFinite(amount) ? amount : 0;
  const period = useMemo(() => (line ? { from: line.effectivity_date, to: line.expiry_date } : undefined), [line]);
  const registry = guessRegistry(line?.allotment_class?.code);
  const releaseAmount = release.release_kind === "full" ? left : release.amount;

  const releaseInput = (): ReleaseInput => ({
    release_kind: release.release_kind,
    amount: release.release_kind === "tranche" ? toPesoString(release.amount) : undefined,
    release_date: release.release_date,
    reference_no: release.reference_no.trim() || null,
  });

  const check = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!line) e.appropriation = "Choose the appropriation line.";
    if (line && !existing) {
      if (!Number.isFinite(amount) || amount <= 0) e.amount = "Enter the allotment amount.";
      else if (amount > unallotted + 1e-9) e.amount = `The allotment amount can't be more than the unallotted balance of the appropriation line (${formatCurrency(unallotted)}).`;
      if (!purpose.trim()) e.purpose = "Enter the purpose.";
      else if (purpose.length > 500) e.purpose = "At most 500 characters.";
    }
    if (line) Object.assign(e, validateRelease(release, { left, period }, existing ? "" : "release."));
    return e;
  };
  const pending = check();
  const sectionDone = { info: !!line, details: !!line && Object.keys(pending).length === 0 };

  const save = async (submit: boolean) => {
    const e = check();
    if (Object.keys(e).length || !line) return setErrors(e);
    setErrors({});
    setGeneral("");

    let allotmentId = existing?.id;
    try {
      const record = existing
        ? await addRelease({ id: existing.id, input: releaseInput() }).unwrap()
        : await create({ appropriation_id: line.id, amount: toPesoString(amount), purpose: purpose.trim(), release: releaseInput() as Required<Pick<ReleaseInput, "release_kind" | "release_date">> & ReleaseInput }).unwrap();
      allotmentId = record.id;
      const draft = [...(record.releases ?? [])].reverse().find((r) => r.status === "draft");
      if (submit && draft) {
        try {
          await submitRelease({ id: record.id, releaseId: draft.id }).unwrap();
          notify("success", "Submitted for approval", `${record.allotment_no} · ${draft.tranche_label}`);
        } catch (err) {
          notify("warning", "Saved as draft, but not submitted", getErrorMessage(err));
        }
      } else notify("success", existing ? "Tranche saved as draft" : "Allotment saved as draft", record.allotment_no);
      router.push(ROUTES.allotment(record.id));
    } catch (err) {
      if (isApiError(err) && err.fieldErrors) setErrors(err.fieldErrors);
      setGeneral(getErrorMessage(err));
      if (allotmentId && !existing) router.push(ROUTES.allotment(allotmentId));
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      <div className="min-w-0 space-y-5">
        {general && <FormAlert>{general}</FormAlert>}

        <FormSection number={1} title="Appropriation Information" open={open[1]} onToggle={() => toggle(1)}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1.3fr)]">
            <FormField label="Fiscal Year" htmlFor="al-fy" required>
              <Input id="al-fy" value={fiscalYearName} disabled />
            </FormField>
            <LinePicker fiscalYearId={fiscalYearId} selected={line} onSelect={onPickLine} error={errors.appropriation} />
            <FormField label="Appropriation Title" htmlFor="al-title">
              <Input id="al-title" value={line ? (line.title ?? line.uacs_object?.description ?? "") : ""} disabled placeholder="—" />
            </FormField>
            <FormField label="Organization/Office" htmlFor="al-org" className="xl:col-span-1">
              <Input id="al-org" value={line?.organization ? `${line.organization.code} - ${line.organization.name}` : ""} disabled placeholder="—" />
            </FormField>
            <FormField label="Program/Activity" htmlFor="al-pap">
              <Input id="al-pap" value={line?.prexc_item?.description ?? ""} disabled placeholder="—" />
            </FormField>
            <FormField label="UACS Code" htmlFor="al-uacs">
              <Input id="al-uacs" value={line?.uacs_object ? `${line.uacs_object.code} · ${line.uacs_object.description}` : ""} disabled placeholder="—" />
            </FormField>
            <FormField label="Remaining Unallotted Balance" htmlFor="al-balance">
              <Input id="al-balance" value={line ? formatCurrency(unallotted) : ""} disabled placeholder="—" />
            </FormField>
          </div>
        </FormSection>

        <FormSection number={2} title={existing ? `Next Tranche of ${existing.allotment_no}` : "Allotment Details"} open={open[2]} onToggle={() => toggle(2)}>
          {!line ? (
            <p className="text-sm text-gray-500">Choose the appropriation line first.</p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <FormField label="Allotment No." htmlFor="al-no" required>
                  <Input id="al-no" value={existing?.allotment_no ?? ""} disabled placeholder="Assigned when saved" />
                </FormField>
                <FormField label="Allotment Class" htmlFor="al-class" required>
                  <Input id="al-class" value={line.allotment_class ? `${registry ?? line.allotment_class.code} - ${line.allotment_class.description}` : ""} disabled />
                </FormField>
                <FormField label="Fund Source" htmlFor="al-fund" required>
                  <Input id="al-fund" value={line.fund_source ? `${line.fund_source.code} - ${line.fund_source.description}` : ""} disabled />
                </FormField>
              </div>
              {existing ? (
                <dl className="grid gap-3 rounded-lg border border-gray-200 p-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
                  <Fact label="Allotment amount" value={formatCurrency(pesos(existing.amount))} />
                  <Fact label="Released" value={formatCurrency(pesos(existing.released_amount))} />
                  <Fact label="Pending approval" value={formatCurrency(pesos(existing.pending_amount))} />
                  <Fact label="Remaining to release" value={formatCurrency(pesos(existing.unreleased_amount))} />
                </dl>
              ) : (
                <FormField label="Allotment Amount" htmlFor="amount" error={errors.amount} required hint={`At most ${formatCurrency(unallotted)} (unallotted).`}>
                  <AmountInput id="amount" value={amount} onChange={setAmount} invalid={!!errors.amount} />
                </FormField>
              )}
              <ReleaseFields values={release} onChange={(p) => setRelease((r) => ({ ...r, ...p }))} errors={errors} prefix={existing ? "" : "release."} left={left} trancheLabel={existing?.next_tranche_label ?? "1st tranche"} />
              {existing ? (
                <div>
                  <p className="text-sm font-medium text-gray-700">Purpose/Particulars</p>
                  <p className="mt-1 text-sm text-gray-900">{existing.purpose}</p>
                </div>
              ) : (
                <FormField label="Purpose/Particulars" htmlFor="purpose" error={errors.purpose} required>
                  <Textarea id="purpose" rows={3} maxLength={500} value={purpose} onChange={(e) => setPurpose(e.target.value)} invalid={!!errors.purpose} placeholder="e.g. Release of 1st tranche allotment for Salaries and Wages - Permanent" />
                  <p className="mt-1 text-right text-xs text-gray-400">{purpose.length}/500</p>
                </FormField>
              )}
              {existing && pesos(existing.pending_amount) > 0 && <FormAlert tone="info">Another tranche is still open (draft, pending or rejected). Finish it on the allotment page first.</FormAlert>}
            </div>
          )}
        </FormSection>

        <FormSection number={3} title="Supporting Documents" open={open[3]} onToggle={() => toggle(3)}>
          <div className="flex gap-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-5 text-sm text-gray-600">
            <Info className="mt-0.5 size-5 shrink-0 text-blue-600" aria-hidden />
            <p>
              Supporting documents are attached to the allotment once it is saved: save it as a draft (or submit it), then upload them on the allotment&apos;s page. Accepted formats:
              PDF, Excel (.xlsx), JPG, PNG (max 5 MB per file, 20 per allotment).
            </p>
          </div>
        </FormSection>

        <FormSection number={4} title="Approval Workflow" open={open[4]} onToggle={() => toggle(4)}>
          <WorkflowStepper preparedBy={user?.name} />
        </FormSection>
      </div>

      <aside className="grid gap-5 md:grid-cols-2 md:items-start xl:sticky xl:top-4 xl:grid-cols-1">
        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-900">Appropriation Details</h2>
          {line ? (
            <dl className="mt-3 divide-y divide-gray-100 text-sm">
              <Row label="Appropriation No." value={line.appropriation_no} />
              <Row label="Fiscal Year" value={line.fiscal_year?.name ?? fiscalYearName} />
              <Row label="Title" value={line.title ?? "—"} />
              <Row label="Organization/Office" value={line.organization ? <>{line.organization.code}<span className="block text-gray-500">{line.organization.name}</span></> : "—"} />
              <Row label="Program/Activity" value={line.prexc_item?.description ?? "—"} />
              <Row label="UACS Code" value={line.uacs_object?.code ?? "—"} />
              <Row label="Description" value={line.uacs_object?.description ?? "—"} />
              <Row label="Fund Source" value={line.fund_source ? `${line.fund_source.code} - ${line.fund_source.description}` : "—"} />
              <Row label="Period" value={`${formatDate(line.effectivity_date)} – ${line.expiry_date ? formatDate(line.expiry_date) : "no set end"}`} />
              <Row label="Appropriation Amount" value={<b>{formatCurrency(pesos(line.amount))}</b>} />
              <Row label="Allotted Amount" value={<b>{formatCurrency(pesos(line.allotted_amount))}</b>} />
              <Row label="Unallotted Balance" value={<b>{formatCurrency(unallotted)}</b>} />
            </dl>
          ) : (
            <p className="mt-3 text-sm text-gray-500">Choose an appropriation line.</p>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-900">Allotment Summary</h2>
          <dl className="mt-3 divide-y divide-gray-100 text-sm">
            <Row label="Allotment No." value={existing?.allotment_no ?? <span className="text-gray-400">Assigned when saved</span>} />
            <Row label="Allotment Class" value={registry ? <Badge tone={REGISTRY_STYLE[registry].tone}>{registry}</Badge> : (line?.allotment_class?.code ?? "—")} />
            <Row label="Allotment Amount" value={<b>{existing ? formatCurrency(pesos(existing.amount)) : Number.isFinite(amount) ? formatCurrency(amount) : "—"}</b>} />
            <Row label="Tranche" value={existing?.next_tranche_label ?? "1st Tranche"} />
            <Row label="Release Amount" value={<b>{Number.isFinite(releaseAmount) && releaseAmount > 0 ? formatCurrency(releaseAmount) : "—"}</b>} />
            <Row label="Release Date" value={release.release_date ? formatDate(release.release_date) : "—"} />
            <Row label="Status" value={<Badge tone="amber">Draft</Badge>} />
          </dl>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-900">Validation</h2>
          <div className={cn("mt-3 flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm", sectionDone.details ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800")}>
            {sectionDone.details ? <CircleCheck className="size-5 shrink-0" /> : <CircleAlert className="size-5 shrink-0" />}
            {sectionDone.details ? "All required fields are completed." : "Some required fields are still empty."}
          </div>
          <ul className="mt-3 space-y-2 text-sm text-gray-700">
            <Check1 done={sectionDone.info} label="Appropriation Information" />
            <Check1 done={sectionDone.details} label="Allotment Details" />
            <li className="flex items-center gap-2 text-gray-500">
              <Circle className="size-5 text-gray-300" aria-hidden /> Supporting Documents (after saving)
            </li>
          </ul>
        </Card>

        <div className="grid gap-3 md:col-span-2 xl:col-span-1">
          <div className="grid grid-cols-2 gap-3">
            <Link href={ROUTES.allotments} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50">
              <X className="size-4" /> Cancel
            </Link>
            <Button variant="outline" size="lg" onClick={() => save(false)} loading={busy} disabled={!line}>
              <Save className="size-4" /> Save as Draft
            </Button>
          </div>
          <Button size="lg" onClick={() => save(true)} loading={busy} disabled={!line}>
            <Check className="size-4" /> Submit for Approval
          </Button>
        </div>
      </aside>
    </div>
  );
}

/** Appropriation No. with a search list of the year's lines that can still take a release. */
function LinePicker({ fiscalYearId, selected, onSelect, error }: { fiscalYearId?: string; selected: AppropriationLine | null; onSelect: (l: AppropriationLine) => void; error?: string }) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(!selected);
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, () => setOpen(false), open && !!selected);
  const search = useDebouncedValue(draft.trim(), 350);
  const lines = useGetAppropriationLinesQuery({ fiscal_year_id: fiscalYearId, has_balance: 1, search: search || undefined, per_page: 10 }, { skip: !fiscalYearId || !open });
  return (
    <div ref={box} className="relative md:col-span-1">
      <FormField label="Appropriation No." htmlFor="al-line" error={error} required>
        <Input
          id="al-line"
          type="search"
          autoComplete="off"
          maxLength={100}
          value={open ? draft : (selected?.appropriation_no ?? "")}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setDraft(e.target.value);
            setOpen(true);
          }}
          placeholder="Search APP no., title, PAP or UACS…"
          leftIcon={<Search className="size-4" />}
          invalid={!!error}
        />
      </FormField>
      {open && (
        <ul className="absolute inset-x-0 z-20 mt-1 max-h-72 md:right-auto md:w-[min(36rem,90vw)] divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {lines.isFetching && !lines.currentData && (
            <li className="p-3">
              <Skeleton className="h-10 w-full" />
            </li>
          )}
          {lines.data?.items.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(l);
                  setOpen(false);
                  setDraft("");
                }}
                className={cn("flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-gray-50", selected?.id === l.id && "bg-brand-50")}
              >
                <span className="min-w-0">
                  <span className="font-medium text-gray-900">{l.appropriation_no}</span> <span className="text-gray-500">· {l.allotment_class?.code}</span>
                  <span className="block truncate text-xs text-gray-500">
                    {l.uacs_object?.code} – {l.uacs_object?.description} · {l.organization?.code}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs">
                  <span className="block font-medium text-gray-900 tabular-nums">{formatCurrency(pesos(l.unallotted_amount))}</span>
                  <span className="text-gray-500">{l.allotment ? `${l.allotment.allotment_no}: next ${l.allotment.next_tranche_label ?? "tranche"}` : "unallotted"}</span>
                </span>
              </button>
            </li>
          ))}
          {lines.data && !lines.data.items.length && <li className="px-3 py-6 text-center text-sm text-gray-500">No lines with a balance{search ? " match the search" : ""}.</li>}
          {lines.error ? <li className="p-3 text-sm text-red-600">{getErrorMessage(lines.error)}</li> : null}
          {selected && (
            <li>
              <button type="button" onClick={() => setOpen(false)} className="w-full px-3 py-2 text-left text-xs text-gray-500 hover:bg-gray-50">
                Keep {selected.appropriation_no}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-gray-900">{value}</dd>
    </div>
  );
}

function Check1({ done, label }: { done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      {done ? <CircleCheck className="size-5 text-green-600" aria-label="Complete" /> : <Circle className="size-5 text-gray-300" aria-label="Incomplete" />}
      {label}
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900 tabular-nums">{value}</dd>
    </div>
  );
}
