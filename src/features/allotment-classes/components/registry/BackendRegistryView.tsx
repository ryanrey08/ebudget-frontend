"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck, CloudUpload, Download, Eye, FileBarChart, FileText, HandCoins, MoreHorizontal, Plus, Search, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatCard } from "@/components/shared/StatCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { FISCAL_YEARS, type FiscalYear } from "@/config/site";
import { useAppDispatch } from "@/store/hooks";
import { fiscalYearChanged } from "@/store/slices/filtersSlice";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useCan } from "@/hooks/useCan";
import { useClientPagination } from "@/hooks/useClientPagination";
import type { AllotmentClassMeta } from "@/lib/constants/allotment-classes";
import { BFARS_REPORTS } from "@/lib/constants/bfars";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCurrency, formatDate, formatPercent, safeRatio } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import { useGetAllotmentRecordTotalsQuery, useGetAllotmentClassSummaryQuery } from "@/features/allotments/services/allotmentRecordsApi";
import { latestTranche, recordAmounts } from "@/features/allotments/records/summary";
import { ALLOTMENT_RECORD_STATUSES, type AllotmentRecord } from "@/features/allotments/types/records";
import { useGetObligationRecordTotalsQuery } from "@/features/obligation-management/services/obligationRecordsApi";
import { obligationAmount } from "@/features/obligation-management/records/summary";
import { ObligationStatusBadge } from "@/features/obligation-management/components/ObligationStatusBadge";
import type { ObligationRecord } from "@/features/obligation-management/types/records";
import { registryConfig } from "../../registryConfig";
import { RegistryOverviewCharts } from "./RegistryOverviewCharts";
import { RaofeCharts } from "./RaofeCharts";

type Tab = "overview" | "allotments" | "tranches" | "obligations" | "disbursements" | "balances" | "reports";
const TABS: Record<"sections" | "status" | "overview" | "raofe", { value: Tab; label: string }[]> = {
  sections: [
    { value: "allotments", label: "Allotments" },
    { value: "obligations", label: "Obligations" },
    { value: "disbursements", label: "Disbursements" },
    { value: "balances", label: "Balances" },
    { value: "reports", label: "Reports" },
  ],
  status: [],
  overview: [
    { value: "overview", label: "Overview" },
    { value: "allotments", label: "Allotments" },
    { value: "obligations", label: "Obligations" },
    { value: "disbursements", label: "Disbursements" },
    { value: "reports", label: "Reports" },
  ],
  raofe: [
    { value: "allotments", label: "All RAOFE Allotments" },
    { value: "tranches", label: "Tranches" },
    { value: "obligations", label: "Obligations" },
    { value: "disbursements", label: "Disbursements" },
    { value: "reports", label: "Reports" },
  ],
};

/** An allotment of the class with what its obligations hold (pending and obligated). */
interface Row {
  a: AllotmentRecord;
  amount: number;
  released: number;
  pending: number;
  obligated: number;
  obligationsPending: number;
}

type StatusGroup = "" | "active" | "approval" | "obligated" | "closed" | "draft";
function statusGroup(r: Row): StatusGroup {
  if (r.a.status === "draft") return "draft";
  if (r.a.status === "cancelled") return "closed";
  if (r.pending > 0 || r.obligationsPending > 0) return "approval";
  if (r.obligated > 0) return "obligated";
  return "active";
}

const NO_DISBURSEMENTS = "Disbursements are not recorded by the backend yet.";

/**
 * Allotment-class page (RAOPS, RAOMO, RAOCO, RAOFE) on the backend:
 * GET /allotments/summary for the class's totals, GET /allotments with
 * allotment_class_id for its allotments, and GET /obligations for what they
 * hold. Same layout as the demo registry; disbursements have no backend yet.
 */
export function BackendRegistryView({ meta }: { meta: AllotmentClassMeta }) {
  const dispatch = useAppDispatch();
  const fy = useBackendFiscalYear();
  const canManage = useCan("allotments.manage");
  const config = registryConfig(meta.slug);
  const variant = config.listVariant;
  const [tab, setTab] = useState<Tab>(variant === "overview" ? "overview" : "allotments");
  const [organization, setOrganization] = useState("");
  const [fundSource, setFundSource] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<StatusGroup>("");

  const summary = useGetAllotmentClassSummaryQuery({ fiscal_year_id: fy.id ?? "" }, { skip: !fy.id });
  const classes = useMemo(() => (summary.data?.by_allotment_class ?? []).filter((c) => c.registry_code === meta.code), [summary.data, meta.code]);
  // One class per registry is the norm: filter on the server; otherwise read the year and filter here.
  const classId = classes.length === 1 ? classes[0].id : undefined;
  const allotments = useGetAllotmentRecordTotalsQuery({ fiscal_year_id: fy.id, allotment_class_id: classId }, { skip: !fy.id || !summary.data });
  const obligations = useGetObligationRecordTotalsQuery({ fiscal_year_id: fy.id }, { skip: !fy.id });
  const loading = fy.isLoading || summary.isLoading || (allotments.isFetching && !allotments.currentData) || (obligations.isFetching && !obligations.currentData);

  const records = useMemo(
    () => (allotments.data?.records ?? []).filter((a) => a.appropriation?.allotment_class?.registry_code === meta.code),
    [allotments.data, meta.code],
  );
  const ids = useMemo(() => new Set(records.map((a) => a.id)), [records]);
  const classObligations = useMemo(() => (obligations.data?.records ?? []).filter((o) => ids.has(o.allotment_id)), [obligations.data, ids]);
  const all: Row[] = useMemo(() => {
    const held = new Map<string, { obligated: number; pending: number }>();
    classObligations.forEach((o) => {
      const h = held.get(o.allotment_id) ?? { obligated: 0, pending: 0 };
      if (o.status === "obligated") h.obligated += obligationAmount(o);
      if (o.status === "pending") h.pending += obligationAmount(o);
      held.set(o.allotment_id, h);
    });
    return records
      .map((a) => {
        const x = recordAmounts(a);
        const h = held.get(a.id);
        return { a, amount: x.amount, released: x.released, pending: x.pending, obligated: h?.obligated ?? 0, obligationsPending: h?.pending ?? 0 };
      })
      .sort((x, y) => x.a.allotment_no.localeCompare(y.a.allotment_no));
  }, [records, classObligations]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(
      (r) =>
        (!organization || String(r.a.appropriation?.organization?.id ?? "") === organization) &&
        (!fundSource || String(r.a.appropriation?.fund_source?.id ?? "") === fundSource) &&
        (!status || r.a.status === status) &&
        (!group || statusGroup(r) === group) &&
        (!q ||
          [r.a.allotment_no, r.a.purpose, r.a.appropriation?.appropriation_no, r.a.appropriation?.organization?.code, r.a.appropriation?.uacs_object?.code, r.a.appropriation?.prexc_item?.description].some((f) =>
            f?.toLowerCase().includes(q),
          )),
    );
  }, [all, organization, fundSource, status, group, search]);
  const paging = useClientPagination(rows, 10);

  const figures = classes.reduce(
    (t, c) => ({
      allotted: t.allotted + pesos(c.allotted_amount),
      obligated: t.obligated + pesos(c.obligated_amount),
      pending: t.pending + pesos(c.pending_obligation_amount),
      balance: t.balance + pesos(c.unobligated_balance),
    }),
    { allotted: 0, obligated: 0, pending: 0, balance: 0 },
  );
  const yearAllotted = pesos(summary.data?.totals.allotted_amount);
  const totals = { allotments: figures.allotted, obligations: figures.obligated, disbursements: 0, balance: figures.balance };
  const valid = all.filter((r) => r.a.status !== "draft" && r.a.status !== "cancelled");
  const orgOptions = [...new Map(records.flatMap((a) => (a.appropriation?.organization ? [[a.appropriation.organization.id, a.appropriation.organization] as const] : []))).values()];
  const fundOptions = [...new Map(records.flatMap((a) => (a.appropriation?.fund_source ? [[a.appropriation.fund_source.id, a.appropriation.fund_source] as const] : []))).values()];

  // Chart inputs, from the class's allotments (cancelled and draft ones count for nothing).
  const byTranche = useMemo(() => {
    const m = new Map<number, { tranche: string; allotment: number; obligations: number; disbursements: number }>();
    valid.forEach((r) =>
      (r.a.releases ?? [])
        .filter((x) => x.status === "released")
        .forEach((x) => {
          const cur = m.get(x.tranche_no) ?? { tranche: x.tranche_label, allotment: 0, obligations: 0, disbursements: 0 };
          cur.allotment += pesos(x.amount);
          m.set(x.tranche_no, cur);
        }),
    );
    classObligations
      .filter((o) => o.status === "obligated" && o.allotment_release)
      .forEach((o) => {
        const cur = m.get(o.allotment_release!.tranche_no);
        if (cur) cur.obligations += obligationAmount(o);
      });
    return [...m.entries()].sort(([x], [y]) => x - y).map(([, v]) => v);
  }, [valid, classObligations]);
  const group2 = <K extends string>(key: (r: Row) => K, label: (r: Row) => string) =>
    [
      ...valid
        .reduce((m, r) => {
          const k = key(r);
          const cur = m.get(k) ?? { key: k, label: label(r), allotment: 0, obligations: 0, disbursements: 0 };
          cur.allotment += r.amount;
          cur.obligations += r.obligated;
          return m.set(k, cur);
        }, new Map<K, { key: K; label: string; allotment: number; obligations: number; disbursements: number }>())
        .values(),
    ].sort((x, y) => y.allotment - x.allotment);
  const byUacs = group2((r) => r.a.appropriation?.uacs_object?.code ?? "—", (r) => r.a.appropriation?.uacs_object?.description ?? r.a.purpose);
  const byAllotmentChart = [...valid]
    .sort((x, y) => y.amount - x.amount)
    .slice(0, 5)
    .map((r) => ({ label: r.a.purpose.slice(0, 22), allotment: r.amount, obligations: r.obligated, disbursements: 0 }));

  const recent = [
    ...all.map((r) => ({ id: r.a.id, date: r.a.created_at, type: "Allotment" as const, ref: r.a.allotment_no, particulars: r.a.purpose, amount: r.amount, status: r.a.status_label, href: ROUTES.allotment(r.a.id) })),
    ...classObligations.map((o) => ({ id: o.id, date: o.created_at, type: "Obligation" as const, ref: o.obligation_no, particulars: o.particulars, amount: obligationAmount(o), status: o.status_label, href: ROUTES.obligation(o.id) })),
  ]
    .sort((x, y) => y.date.localeCompare(x.date))
    .slice(0, 5);

  const exportCsv = () =>
    downloadCsv(
      `ebudget-${meta.code.toLowerCase()}-fy${fy.year}`,
      toCsv(
        ["Allotment No.", "Tranche", "Office", "UACS", "Particulars", "Allotment Amount", "Released", "Obligated", "Pending Obligations", "Unobligated Balance", "Status"],
        rows.map((r) => [
          r.a.allotment_no,
          latestTranche(r.a),
          r.a.appropriation?.organization?.code,
          r.a.appropriation?.uacs_object?.code,
          r.a.purpose,
          r.amount.toFixed(2),
          r.released.toFixed(2),
          r.obligated.toFixed(2),
          r.obligationsPending.toFixed(2),
          (r.amount - r.obligated).toFixed(2),
          r.a.status_label,
        ]),
      ),
    );

  const money = (v: number) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(v).replace("₱", "")}</span>;
  const none = (
    <span className="text-gray-300" title={NO_DISBURSEMENTS}>
      —
    </span>
  );
  const raofe = variant === "raofe";
  const allColumns: (Column<Row> & { only?: (typeof variant)[] })[] = [
    { key: "no", header: "#", cell: (r) => rows.indexOf(r) + 1 },
    {
      key: "allotmentNo",
      header: "Allotment No.",
      cell: (r) => (
        <Link href={ROUTES.allotment(r.a.id)} className="whitespace-nowrap text-blue-700 underline-offset-2 hover:underline">
          {r.a.allotment_no}
        </Link>
      ),
    },
    { key: "tranche", only: ["sections", "status"], header: "Tranche", hideBelow: "wide", cell: (r) => <span className="whitespace-nowrap">{latestTranche(r.a)}</span> },
    { key: "reference", only: ["overview"], header: "Reference (GAA)", hideBelow: "wide", cell: (r) => <span className="whitespace-nowrap">{r.a.appropriation?.appropriation_no}</span> },
    { key: "uacs", only: ["status", "overview", "raofe"], header: raofe ? "Code" : "UACS Code", hideBelow: "md", cell: (r) => <span className="tabular-nums">{r.a.appropriation?.uacs_object?.code ?? "—"}</span> },
    { key: "dept", only: ["sections"], header: "Department/Office", hideBelow: "md", cell: (r) => <span title={r.a.appropriation?.organization?.name}>{r.a.appropriation?.organization?.code ?? "—"}</span> },
    { key: "particulars", header: raofe ? "Description" : "Particulars / Description", className: "min-w-40", cell: (r) => r.a.purpose },
    { key: "deptAfter", only: ["raofe"], header: "Department/Office", hideBelow: "wide", cell: (r) => r.a.appropriation?.organization?.code ?? "—" },
    { key: "amount", header: "Allotment Amount (₱)", align: "right", cell: (r) => money(r.amount) },
    { key: "obligations", header: "Obligations (₱)", align: "right", hideBelow: "md", cell: (r) => <span title={r.obligationsPending ? `${formatCurrency(r.obligationsPending)} pending approval` : undefined}>{money(r.obligated)}</span> },
    { key: "disbursements", header: "Disbursements (₱)", align: "right", hideBelow: "wide", cell: () => none },
    { key: "balance", header: "Balance (₱)", align: "right", hideBelow: "lg", cell: (r) => money(r.amount - r.obligated) },
    {
      key: "utilization",
      only: ["overview", "raofe"],
      header: "Utilization",
      hideBelow: "lg",
      cell: (r) => {
        const pct = Math.round(safeRatio(r.obligated, r.amount) * 100);
        return (
          <span className="flex min-w-28 items-center gap-2">
            <span className="w-9 text-xs tabular-nums">{pct}%</span>
            <span className="h-1.5 flex-1 rounded-full bg-gray-100">
              <span className={cn("block h-full rounded-full", pct >= 75 ? "bg-brand-500" : pct >= 50 ? "bg-amber-400" : "bg-blue-500")} style={{ width: `${Math.min(pct, 100)}%` }} />
            </span>
          </span>
        );
      },
    },
    { key: "status", header: "Status", align: "center", cell: (r) => <StatusBadge status={r.a.status_label} /> },
    {
      key: "actions",
      header: "Actions",
      align: "center",
      cell: (r) => (
        <DropdownMenu
          label={`Actions for ${r.a.allotment_no}`}
          triggerClassName="rounded-md px-2 py-0.5 text-gray-600 hover:bg-gray-100"
          trigger={<MoreHorizontal className="size-4" />}
          items={[
            { label: "View details", icon: Eye, href: ROUTES.allotment(r.a.id) },
            { label: "New obligation", icon: Plus, href: ROUTES.newObligation, disabled: !(r.a.status === "active" || r.a.status === "fully_released") },
          ]}
        />
      ),
    },
  ];
  const columns = allColumns.filter((c) => !c.only || c.only.includes(variant));

  const newButton = canManage ? (
    <Link href={ROUTES.newAllotment} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-blue-700">
      <Plus className="size-4" /> {variant === "sections" || variant === "overview" ? "New Allotment" : `New ${meta.code} Allotment`}
    </Link>
  ) : null;

  if (fy.missing) return <MissingFiscalYear year={fy.year} />;

  return (
    <>
      <PageHeader
        title={variant === "sections" ? `${meta.code} Allotments` : meta.code}
        description={
          <>
            <span className="block text-lg text-blue-800">{classes[0]?.registry_label ?? meta.name}</span>
            Allotments recorded under {meta.code} ({classes.map((c) => c.description).join(", ") || meta.expenseClass}) and the obligations charged to them.
          </>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <StatCard
          label={raofe ? "Total Allotment Amount" : "Total Allotment"}
          value={formatCurrency(figures.allotted)}
          caption={`${formatPercent(safeRatio(figures.allotted, yearAllotted), 1)} of FY ${fy.year} Allotments`}
          icon={Wallet}
          iconTone="blue"
          progress={{ value: safeRatio(figures.allotted, yearAllotted), tone: "blue" }}
          loading={loading}
        />
        <StatCard
          label="Total Obligations"
          value={formatCurrency(figures.obligated)}
          caption={`${formatPercent(safeRatio(figures.obligated, figures.allotted), 1)} of Allotment · ${formatCurrency(figures.pending)} pending`}
          icon={CircleCheck}
          iconTone="green"
          progress={{ value: safeRatio(figures.obligated, figures.allotted), tone: "green" }}
          loading={loading}
        />
        <StatCard label="Total Disbursements" value="—" caption={NO_DISBURSEMENTS} captionClassName="text-gray-400" icon={HandCoins} iconTone="amber" loading={loading} />
        <StatCard
          label="Available Balance"
          value={formatCurrency(figures.balance)}
          caption={`Unobligated · ${formatPercent(safeRatio(figures.balance, figures.allotted), 1)} of Allotment`}
          icon={FileText}
          iconTone="dark"
          progress={{ value: safeRatio(figures.balance, figures.allotted), tone: "amber" }}
          loading={loading}
        />
      </div>

      {variant === "status" ? (
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label={`${meta.code} status`} className="flex flex-wrap gap-2">
            {(
              [
                ["", `All ${meta.code} Allotments`],
                ["active", "Active"],
                ["approval", "For Approval"],
                ["obligated", "Obligated"],
                ["closed", "Cancelled"],
                ["draft", "Drafts"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                type="button"
                aria-selected={group === value}
                onClick={() => setGroup(value)}
                className={cn(
                  "h-10 rounded-lg border px-4 text-sm font-medium transition-colors",
                  group === value ? "border-brand-600 bg-brand-600 text-white shadow-sm" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {newButton}
        </div>
      ) : (
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label={`${meta.code} sections`} className="flex flex-wrap gap-2">
            {TABS[variant].map((t) => (
              <button
                key={t.value}
                role="tab"
                type="button"
                aria-selected={tab === t.value}
                onClick={() => setTab(t.value)}
                className={cn(
                  "h-10 rounded-lg border px-5 text-sm font-medium transition-colors",
                  tab === t.value ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {!raofe && canManage && (
              <Link href={ROUTES.gaaUpload} className="inline-flex h-10 items-center gap-2 rounded-lg border border-blue-600 bg-white px-4 text-sm font-medium text-blue-700 hover:bg-blue-50">
                <CloudUpload className="size-4" /> {variant === "overview" ? "Upload from GAA" : "Import from GAA"}
              </Link>
            )}
            {newButton}
            {variant === "overview" && (
              <Button variant="outline" onClick={exportCsv}>
                <Download className="size-4" /> Export
              </Button>
            )}
          </div>
        </div>
      )}

      {(tab === "allotments" || tab === "overview") && (
        <>
          <Card className="mb-5 overflow-hidden">
            <div className={cn("grid gap-3 px-5 py-4 sm:grid-cols-2 xl:items-end", variant === "sections" ? "lg:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,11rem))_minmax(0,1fr)]" : "lg:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,12rem))_minmax(0,1fr)]")}>
              <F label="Fiscal Year" id="r-fy">
                <Select id="r-fy" value={String(fy.year)} onChange={(e) => dispatch(fiscalYearChanged(Number(e.target.value) as FiscalYear))} options={FISCAL_YEARS.map((y) => ({ value: String(y), label: `FY ${y}` }))} />
              </F>
              <F label="Department/Office" id="r-dept">
                <Select id="r-dept" value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="All Departments" options={orgOptions.map((o) => ({ value: String(o.id), label: `${o.code} – ${o.name}` }))} />
              </F>
              {variant === "sections" && (
                <F label="Source" id="r-fund">
                  <Select id="r-fund" value={fundSource} onChange={(e) => setFundSource(e.target.value)} placeholder="All" options={fundOptions.map((f) => ({ value: String(f.id), label: `${f.code} - ${f.description}` }))} />
                </F>
              )}
              <F label="Status" id="r-status">
                <Select id="r-status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All" options={ALLOTMENT_RECORD_STATUSES.map((s) => ({ value: s.value, label: s.label }))} />
              </F>
              <div className={cn("flex gap-2 sm:col-span-2 xl:col-span-1", variant === "sections" ? "lg:col-span-4" : "lg:col-span-3")}>
                <label htmlFor="r-search" className="sr-only">
                  Search allotments
                </label>
                <div className="flex-1">
                  <Input id="r-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search allotment no., UACS, description, office…" leftIcon={<Search className="size-4" />} />
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setOrganization("");
                    setFundSource("");
                    setStatus("");
                    setSearch("");
                    setGroup("");
                  }}
                >
                  Reset
                </Button>
              </div>
            </div>
            <DataTable
              dense
              columns={columns}
              rows={paging.pageItems}
              rowKey={(r) => r.a.id}
              loading={loading}
              error={allotments.error ?? summary.error ?? fy.error}
              onRetry={allotments.refetch}
              emptyTitle={`No ${meta.code} allotments found`}
              emptyDescription={classes.length ? "Adjust the filters or create a new allotment." : `No allotment class maps to ${meta.code} in the master data.`}
              caption={`${meta.code} allotments`}
            />
            {paging.total > 0 && (
              <div className="flex flex-wrap items-center justify-between border-t border-gray-100">
                <Pagination page={paging.page} pageSize={paging.pageSize} total={paging.total} onPageChange={paging.setPage} pageSizeOptions={[10, 25, 50]} onPageSizeChange={paging.setPageSize} />
                <div className="px-5 pb-3 sm:pb-0">
                  <Button variant="outline" size="sm" onClick={exportCsv}>
                    <Download className="size-4" /> Export CSV
                  </Button>
                </div>
              </div>
            )}
          </Card>
          {/* As in the demo registry: charts under the RAOFE list and on the RAOCO overview. */}
          {!(raofe || tab === "overview") ? null : loading ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : raofe ? (
            <RaofeCharts code={meta.code} rows={byUacs.map((u) => ({ label: u.label, allotment: u.allotment, obligations: u.obligations, disbursements: 0 }))} />
          ) : (
            <>
              <RegistryOverviewCharts code={meta.code} totals={totals} byAllotment={byAllotmentChart} />
              <RecentTransactions items={recent} onViewAll={() => setTab("obligations")} />
            </>
          )}
          <p className="mt-3 text-xs text-gray-500">{NO_DISBURSEMENTS} Disbursement figures show as zero.</p>
        </>
      )}

      {tab === "obligations" && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4">
            <h2 className="text-lg font-semibold text-gray-900">{meta.code} Obligations</h2>
            <p className="text-sm text-gray-500">Obligations charged to allotments in this class.</p>
          </div>
          <DataTable
            dense
            columns={obligationColumns}
            rows={classObligations}
            rowKey={(o) => o.id}
            loading={loading}
            error={obligations.error}
            onRetry={obligations.refetch}
            emptyTitle={`No ${meta.code} obligations yet`}
            caption={`${meta.code} obligations`}
          />
        </Card>
      )}

      {tab === "disbursements" && (
        <Card>
          <EmptyState title="No disbursement data" description={`${NO_DISBURSEMENTS} Obligations are tracked on the Obligations tab.`} />
        </Card>
      )}

      {tab === "tranches" && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4">
            <h2 className="text-lg font-semibold text-gray-900">{meta.code} Tranches</h2>
            <p className="text-sm text-gray-500">Released money and obligations per tranche.</p>
          </div>
          <DataTable
            dense
            columns={[
              { key: "tranche", header: "Tranche", cell: (t: (typeof byTranche)[number]) => t.tranche },
              { key: "allotment", header: "Released (₱)", align: "right", cell: (t: (typeof byTranche)[number]) => money(t.allotment) },
              { key: "obligations", header: "Obligations (₱)", align: "right", cell: (t: (typeof byTranche)[number]) => money(t.obligations) },
              { key: "disbursements", header: "Disbursements (₱)", align: "right", hideBelow: "md", cell: () => none },
              { key: "balance", header: "Balance (₱)", align: "right", hideBelow: "md", cell: (t: (typeof byTranche)[number]) => money(t.allotment - t.obligations) },
              { key: "util", header: "Utilization", align: "right", cell: (t: (typeof byTranche)[number]) => formatPercent(safeRatio(t.obligations, t.allotment), 1) },
            ]}
            rows={byTranche}
            rowKey={(t) => t.tranche}
            loading={loading}
            emptyTitle="No released tranches yet"
            caption={`${meta.code} tranches`}
          />
        </Card>
      )}

      {tab === "balances" && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4">
            <h2 className="text-lg font-semibold text-gray-900">{meta.code} Balances</h2>
            <p className="text-sm text-gray-500">Released, obligated and unobligated amounts per allotment.</p>
          </div>
          <DataTable
            dense
            columns={[
              {
                key: "no",
                header: "Allotment No.",
                cell: (r: Row) => (
                  <Link href={ROUTES.allotment(r.a.id)} className="text-blue-700 hover:underline">
                    {r.a.allotment_no}
                  </Link>
                ),
              },
              { key: "dept", header: "Department/Office", hideBelow: "md", cell: (r: Row) => r.a.appropriation?.organization?.code ?? "—" },
              { key: "amount", header: "Allotment", align: "right", cell: (r: Row) => money(r.amount) },
              { key: "released", header: "Released", align: "right", hideBelow: "md", cell: (r: Row) => money(r.released) },
              { key: "obl", header: "Obligations", align: "right", cell: (r: Row) => money(r.obligated) },
              { key: "pend", header: "Pending Obligations", align: "right", hideBelow: "lg", cell: (r: Row) => money(r.obligationsPending) },
              { key: "unobl", header: "Unobligated Balance", align: "right", cell: (r: Row) => money(r.amount - r.obligated) },
            ]}
            rows={valid}
            rowKey={(r) => r.a.id}
            loading={loading}
            caption={`${meta.code} balances`}
          />
        </Card>
      )}

      {tab === "reports" && (
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-gray-900">{meta.code} Reports</h2>
          <p className="text-sm text-gray-500">Reports that include {meta.code} figures.</p>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {BFARS_REPORTS.filter((r) => ["bfars-2", "bfars-3", "bfars-4", "bfars-8"].includes(r.id)).map((r) => (
              <Link key={r.id} href={ROUTES.bfars(r.id)} className="flex gap-3 rounded-xl border border-gray-200 p-4 hover:shadow-md">
                <FileBarChart className="size-6 shrink-0 text-brand-600" aria-hidden />
                <span className="text-sm">
                  <span className="block font-semibold text-gray-900">
                    BFARS {r.number} – {r.code}
                  </span>
                  <span className="text-gray-600">{r.title}</span>
                </span>
              </Link>
            ))}
            <button type="button" onClick={exportCsv} className="flex gap-3 rounded-xl border border-gray-200 p-4 text-left hover:shadow-md">
              <Download className="size-6 shrink-0 text-blue-600" aria-hidden />
              <span className="text-sm">
                <span className="block font-semibold text-gray-900">{meta.code} Allotment Register (CSV)</span>
                <span className="text-gray-600">Download the allotments shown on this page.</span>
              </span>
            </button>
          </div>
        </Card>
      )}
    </>
  );
}

const obligationColumns: Column<ObligationRecord>[] = [
  {
    key: "no",
    header: "Obligation No.",
    cell: (o) => (
      <Link href={ROUTES.obligation(o.id)} className="whitespace-nowrap text-blue-700 hover:underline">
        {o.obligation_no}
      </Link>
    ),
  },
  { key: "date", header: "Date", hideBelow: "md", cell: (o) => <span className="whitespace-nowrap">{formatDate(o.obligation_date)}</span> },
  { key: "allotment", header: "Allotment No.", hideBelow: "lg", cell: (o) => o.allotment?.allotment_no ?? "—" },
  { key: "payee", header: "Payee", hideBelow: "md", cell: (o) => o.payee.name },
  { key: "particulars", header: "Particulars", className: "min-w-40", cell: (o) => o.particulars },
  { key: "amount", header: "Amount (₱)", align: "right", cell: (o) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(obligationAmount(o)).replace("₱", "")}</span> },
  { key: "status", header: "Status", align: "center", cell: (o) => <ObligationStatusBadge status={o.status} label={o.status_label} /> },
];

function F({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
    </div>
  );
}

interface RecentItem {
  id: string;
  date: string;
  type: "Allotment" | "Obligation";
  ref: string;
  particulars: string;
  amount: number;
  status: string;
  href: string;
}

function RecentTransactions({ items, onViewAll }: { items: RecentItem[]; onViewAll: () => void }) {
  return (
    <Card className="mt-5 overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4">
        <h2 className="text-lg font-semibold text-gray-900">Recent Transactions</h2>
        <button type="button" onClick={onViewAll} className="text-sm font-medium text-blue-600 hover:underline">
          View All
        </button>
      </div>
      <DataTable
        dense
        rows={items}
        rowKey={(t) => t.id}
        caption="Recent transactions"
        emptyTitle="No transactions yet"
        columns={[
          { key: "date", header: "Date", cell: (t) => <span className="whitespace-nowrap">{formatDate(t.date)}</span> },
          { key: "type", header: "Transaction Type", cell: (t) => <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", t.type === "Allotment" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>{t.type}</span> },
          {
            key: "ref",
            header: "Reference No.",
            cell: (t) => (
              <Link href={t.href} className="whitespace-nowrap text-blue-700 hover:underline">
                {t.ref}
              </Link>
            ),
          },
          { key: "particulars", header: "Particulars", hideBelow: "md", cell: (t) => t.particulars },
          { key: "amount", header: "Amount (₱)", align: "right", cell: (t) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(t.amount).replace("₱", "")}</span> },
          { key: "status", header: "Status", align: "center", cell: (t) => <StatusBadge status={t.status} /> },
        ]}
      />
    </Card>
  );
}
