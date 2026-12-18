"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  ChartPie,
  ChevronDown,
  CircleDashed,
  CloudUpload,
  Database,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { DonutChart } from "@/components/charts/DonutChart";
import { StatCard } from "@/components/shared/StatCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { BackendRequired, MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { PromptDialog } from "@/components/backend/PromptDialog";
import { LookupSelect } from "@/features/master-data/components/LookupSelect";
import { useGetAllotmentClassRecordsQuery } from "@/features/master-data/services/masterDataApi";
import type { AllotmentRegistryCode } from "@/features/master-data/types";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useCan } from "@/hooks/useCan";
import { useNotify } from "@/hooks/useNotify";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCompactCurrency, formatCurrency, formatDate, formatNumber } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import { useDeleteAppropriationLineMutation, useGetAppropriationLinesQuery, useGetAppropriationLineTotalsQuery } from "../../services/appropriationLinesApi";
import { useGetAppropriationAccountQuery, useGetAppropriationAccountsQuery, useGetAppropriationAccountSummaryQuery, useGetRevisedCoaStatusQuery, useGetRevisedCoaTreeQuery } from "../../services/revisedCoaApi";
import { LINK_STATE_TONE, rcaLabel, rcaPath, rcaStatusLabel, type AppropriationAccount } from "../../types/revisedCoa";
import { FUND_COLORS, REGISTRY_STYLE, TYPE_TAB_LABELS, guessRegistry, lineStatus, type AppropriationLineTotals, type LineGroupTotal } from "../../lines/summary";
import { AutoLinkAccountsModal } from "../revised-coa/AutoLinkAccountsModal";
import { lineHeadingOptions } from "../revised-coa/headings";
import { APPROPRIATION_LEVELS, APPROPRIATION_TYPES, type AppropriationLevel, type AppropriationLine, type AppropriationType } from "../../types/lines";

export function AppropriationLinesView() {
  const canManage = useCan("appropriations.manage");
  return (
    <>
      <PageHeader
        title="Appropriations"
        description="Manage budget appropriations based on the General Appropriations Act (GAA)."
        actions={
          canManage ? (
            <DropdownMenu
              label="New Appropriation"
              triggerClassName="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
              trigger={
                <>
                  <Plus className="size-4" /> New Appropriation <ChevronDown className="size-4" />
                </>
              }
              items={[
                { label: "Create manually", icon: FilePlus2, href: ROUTES.newAppropriation },
                { label: "Import from GAA file", icon: CloudUpload, href: ROUTES.gaaUpload },
              ]}
            />
          ) : undefined
        }
      />
      <BackendRequired>
        <LinesTable />
      </BackendRequired>
    </>
  );
}

type TypeTab = AppropriationType | "all";

function LinesTable() {
  const notify = useNotify();
  const fy = useBackendFiscalYear();
  const canManage = useCan("appropriations.manage");
  const canAllot = useCan("allotments.manage");
  const [organization, setOrganization] = useState("");
  const [allotmentClass, setAllotmentClass] = useState("");
  const [fundSource, setFundSource] = useState("");
  const [program, setProgram] = useState("");
  const [tab, setTab] = useState<TypeTab>("all");
  const [level, setLevel] = useState<AppropriationLevel | "">("");
  /** "", "linked", "unlinked", or the UACS code of a Revised COA classification or sub-class. */
  const [rca, setRca] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [moreFilters, setMoreFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [selected, setSelected] = useState<AppropriationLine | null>(null);
  const [deleting, setDeleting] = useState<AppropriationLine | null>(null);
  const [remove] = useDeleteAppropriationLineMutation();
  const [autoLinking, setAutoLinking] = useState(false);
  const coa = useGetRevisedCoaStatusQuery();
  const coaReady = !!coa.data?.available;
  const tree = useGetRevisedCoaTreeQuery(undefined, { skip: !coaReady });
  const headings = useMemo(() => lineHeadingOptions(tree.data ?? []), [tree.data]);
  const classes = useGetAllotmentClassRecordsQuery({ per_page: 100 });
  const registryOf = useMemo(() => {
    const byId = new Map<number, AllotmentRegistryCode>((classes.data?.items ?? []).map((c) => [c.id, c.registry_code]));
    return (ref: { id: number; code: string } | undefined) => (ref ? (byId.get(ref.id) ?? guessRegistry(ref.code)) : null);
  }, [classes.data]);

  useEffect(() => setPage(1), [organization, allotmentClass, fundSource, program, tab, level, rca, search, perPage, fy.id]);

  // Everything but the type tab: the tabs, stat cards and summaries count across types.
  const filters = {
    fiscal_year_id: fy.id,
    organization_id: organization ? Number(organization) : undefined,
    allotment_class_id: allotmentClass ? Number(allotmentClass) : undefined,
    fund_source_id: fundSource ? Number(fundSource) : undefined,
    prexc_item_id: program ? Number(program) : undefined,
    level: level || undefined,
    rca_linked: rca === "linked" ? (1 as const) : rca === "unlinked" ? (0 as const) : undefined,
    rca_heading: /^\d{8}$/.test(rca) ? rca : undefined,
    search: search || undefined,
  };
  const list = useGetAppropriationLinesQuery({ ...filters, type: tab === "all" ? undefined : tab, page, per_page: perPage }, { skip: !fy.id });
  const totals = useGetAppropriationLineTotalsQuery(filters, { skip: !fy.id });
  // Revised COA links of the lines on this page. Optional: the table works without them.
  const ids = useMemo(() => list.data?.items.map((l) => l.id) ?? [], [list.data]);
  const rowNo = useMemo(() => new Map(ids.map((id, i) => [id, (page - 1) * perPage + i + 1])), [ids, page, perPage]);
  const links = useGetAppropriationAccountsQuery({ appropriation_ids: ids, per_page: Math.max(ids.length, 1) }, { skip: !ids.length || !coa.data?.shared });
  const linkOf = useMemo(() => new Map((links.data?.items ?? []).map((a) => [a.appropriation_id, a])), [links.data]);
  const summary = useGetAppropriationAccountSummaryQuery({ fiscalYearId: fy.id ?? "" }, { skip: !fy.id || !coa.data?.shared });
  const editable = fy.record?.status === "open";
  const loading = fy.isLoading || (list.isFetching && !list.currentData);
  const statsLoading = fy.isLoading || (totals.isFetching && !totals.currentData);
  const t = totals.data;
  const unreleased = t ? Math.max(t.amount - t.released, 0) : 0;
  const pct = (part: number) => (t && t.amount ? `${((part / t.amount) * 100).toFixed(2)}%` : "0.00%");

  const clearFilters = () => {
    setOrganization("");
    setAllotmentClass("");
    setFundSource("");
    setProgram("");
    setLevel("");
    setRca("");
    setSearchDraft("");
    setSearch("");
  };

  const exportCsv = (rows: AppropriationLine[], scope: string) => {
    const csv = toCsv(
      ["No.", "Appropriation No.", "Org Code", "Organization/Office", "UACS Code", "Description", "Appropriation Amount", "Allotted", "Fund Source", "Allotment Class", "Program/Activity", "Type", "Status"],
      rows.map((l, i) => [
        i + 1,
        l.appropriation_no,
        l.organization?.code,
        l.organization?.name,
        l.uacs_object?.code,
        l.uacs_object?.description ?? l.title,
        pesos(l.amount).toFixed(2),
        pesos(l.allotted_amount).toFixed(2),
        l.fund_source?.code,
        registryOf(l.allotment_class) ?? l.allotment_class?.code,
        l.prexc_item?.description,
        l.type_label,
        lineStatus(l).label,
      ]),
    );
    downloadCsv(`appropriations-fy${fy.year}-${scope}`, csv);
  };

  const columns: Column<AppropriationLine>[] = [
    { key: "n", header: "#", cell: (l) => <span className="text-gray-500 tabular-nums">{rowNo.get(l.id)}</span> },
    {
      key: "org",
      header: "Org Code",
      cell: (l) => (
        <span className="whitespace-nowrap tabular-nums" title={l.appropriation_no}>
          {l.organization?.code ?? "—"}
        </span>
      ),
    },
    { key: "office", header: "Organization/Office", hideBelow: "xl", className: "min-w-44", cell: (l) => l.organization?.name ?? "—" },
    { key: "uacs", header: "UACS Code", cell: (l) => <span className="tabular-nums">{l.uacs_object?.code ?? "—"}</span> },
    {
      key: "desc",
      header: "Description",
      className: "min-w-48",
      cell: (l) => (
        <span>
          {l.uacs_object?.description ?? l.title}
          {l.title && l.title !== l.uacs_object?.description && <span className="block text-xs text-gray-500">{l.title}</span>}
        </span>
      ),
    },
    { key: "amount", header: "Appropriation Amount", align: "right", cell: (l) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(pesos(l.amount))}</span> },
    { key: "fund", header: "Fund Source", hideBelow: "md", cell: (l) => <span title={l.fund_source?.description}>{l.fund_source?.code ?? "—"}</span> },
    {
      key: "class",
      header: "Allotment Class",
      align: "center",
      cell: (l) => {
        const reg = registryOf(l.allotment_class);
        return (
          <span title={l.allotment_class ? `${l.allotment_class.code} – ${l.allotment_class.description}` : undefined}>
            <Badge tone={reg ? REGISTRY_STYLE[reg].tone : "gray"}>{reg ?? l.allotment_class?.code ?? "—"}</Badge>
          </span>
        );
      },
    },
    { key: "pap", header: "Program/Activity", hideBelow: "lg", className: "min-w-40", cell: (l) => <span title={l.prexc_item?.code}>{l.prexc_item?.description ?? "—"}</span> },
    {
      key: "rca",
      header: "Revised COA Account",
      hideBelow: "wide",
      className: "min-w-44",
      cell: (l) => <AccountCell account={linkOf.get(l.id)} loading={links.isFetching && !links.data} />,
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      cell: (l) => {
        const s = lineStatus(l);
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "center",
      cell: (l) => (
        <DropdownMenu
          label={`Actions for ${l.appropriation_no}`}
          triggerClassName="rounded-md border border-gray-200 px-2 py-0.5 text-gray-600 hover:bg-gray-100"
          trigger={<MoreHorizontal className="size-4" />}
          items={[
            { label: "View details", icon: Eye, onSelect: () => setSelected(l) },
            ...(canManage ? [{ label: "Edit", icon: Pencil, href: ROUTES.editAppropriation(l.id), disabled: !editable }] : []),
            ...(canAllot
              ? [
                  l.allotment
                    ? { label: `Open ${l.allotment.allotment_no}`, icon: Wallet, href: ROUTES.allotment(l.allotment.id) }
                    : { label: "Create allotment", icon: FilePlus2, href: `${ROUTES.newAllotment}?appropriation=${l.id}`, disabled: !editable },
                ]
              : []),
            ...(canManage ? [{ label: "Delete", icon: Trash2, danger: true, disabled: !editable || !!l.allotment, onSelect: () => setDeleting(l) }] : []),
          ]}
        />
      ),
    },
  ];

  if (fy.missing) return <MissingFiscalYear year={fy.year} />;

  const tabs: { value: TypeTab; label: string; count?: number }[] = [
    { value: "all", label: "All Appropriations", count: t?.count },
    ...APPROPRIATION_TYPES.filter((x) => (t?.byType[x.value]?.count ?? 0) > 0 || x.value === tab).map((x) => ({
      value: x.value,
      label: TYPE_TAB_LABELS[x.value],
      count: t?.byType[x.value]?.count ?? 0,
    })),
  ];

  return (
    <>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <StatCard label="Total Appropriations" value={formatCurrency(t?.amount ?? 0)} caption={`FY ${fy.year} GAA`} icon={Database} iconTone="red" loading={statsLoading} />
        <StatCard label="Number of Appropriations" value={formatNumber(t?.count ?? 0)} caption="Budget items" icon={FileText} iconTone="dark" loading={statsLoading} />
        <StatCard label="Released" value={formatCurrency(t?.released ?? 0)} caption={pct(t?.released ?? 0)} icon={ChartPie} iconTone="blue" loading={statsLoading} />
        <StatCard label="Unreleased" value={formatCurrency(unreleased)} caption={pct(unreleased)} icon={CircleDashed} iconTone="green" loading={statsLoading} />
      </div>

      <Card className="mb-5 p-4">
        <form
          className="grid gap-3 md:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,12rem))_minmax(0,1fr)_auto] xl:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft.trim());
          }}
        >
          <Filter label="Fund Source" id="f-fund">
            <LookupSelect id="f-fund" kind="fund" value={fundSource} onChange={setFundSource} placeholder="All" />
          </Filter>
          <Filter label="Program/Activity" id="f-pap">
            <LookupSelect id="f-pap" kind="prexc" value={program} onChange={setProgram} placeholder="All" />
          </Filter>
          <Filter label="Allotment Class" id="f-class">
            <LookupSelect id="f-class" kind="class" value={allotmentClass} onChange={setAllotmentClass} placeholder="All" />
          </Filter>
          <div className="md:col-span-2 xl:col-span-1">
            <label htmlFor="f-search" className="sr-only">
              Search
            </label>
            <Input
              id="f-search"
              type="search"
              maxLength={100}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search by Org Code, UACS Code or Description…"
              leftIcon={<Search className="size-4" />}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit">
              <Search className="size-4" /> Search
            </Button>
            <Button variant="outline" onClick={clearFilters}>
              Clear
            </Button>
          </div>
        </form>
        {moreFilters && (
          <div className="mt-4 grid gap-3 border-t border-gray-100 pt-4 md:grid-cols-3">
            <Filter label="Organization" id="f-org">
              <LookupSelect id="f-org" kind="organization" value={organization} onChange={setOrganization} placeholder="All" />
            </Filter>
            <Filter label="Level" id="f-level">
              <Select id="f-level" value={level} onChange={(e) => setLevel(e.target.value as AppropriationLevel | "")} placeholder="All" options={APPROPRIATION_LEVELS} />
            </Filter>
            <Filter label="Revised COA Account" id="f-rca">
              <Select
                id="f-rca"
                value={rca}
                onChange={(e) => setRca(e.target.value)}
                placeholder="All"
                options={[{ value: "linked", label: "Linked" }, { value: "unlinked", label: "Not linked" }, ...headings]}
              />
            </Filter>
          </div>
        )}
      </Card>

      {/* Charts above the table (Ryan, 2026-12-18). */}
      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <ClassSummary totals={t} loading={statsLoading} registryOf={registryOf} />
        <FundSummary totals={t} loading={statsLoading} />
      </div>

      <Card className="mb-5 overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200 px-4 pt-3">
          <div role="tablist" aria-label="Appropriation type" className="-mb-px flex gap-1 overflow-x-auto">
            {tabs.map((x) => {
              const active = x.value === tab;
              return (
                <button
                  key={x.value}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setTab(x.value)}
                  className={cn(
                    "border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap transition-colors",
                    active ? "border-brand-600 text-brand-700" : "border-transparent text-gray-600 hover:text-gray-900",
                  )}
                >
                  {x.label}
                  {x.count !== undefined && ` (${formatNumber(x.count)})`}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2 pb-3">
            {canManage && coaReady && editable && (
              <Button variant="outline" className="h-9" onClick={() => setAutoLinking(true)}>
                <Link2 className="size-4" /> Link Revised COA
              </Button>
            )}
            <Link href={ROUTES.gaaUpload} className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
              <CloudUpload className="size-4" /> Upload GAA
            </Link>
            <DropdownMenu
              label="Export"
              triggerClassName="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
              trigger={
                <>
                  <Download className="size-4" /> Export <ChevronDown className="size-4" />
                </>
              }
              items={[
                { label: "This page (CSV)", icon: FileText, disabled: !list.data?.items.length, onSelect: () => exportCsv(list.data?.items ?? [], `page-${page}`) },
                {
                  label: "All matching lines (CSV)",
                  icon: Download,
                  disabled: !t?.lines.length,
                  onSelect: () => exportCsv((t?.lines ?? []).filter((l) => tab === "all" || l.type === tab), tab === "all" ? "all" : tab),
                },
              ]}
            />
            <Button
              variant="outline"
              size="icon"
              className={cn("size-9", moreFilters && "border-brand-300 bg-brand-50 text-brand-700")}
              aria-label="More filters"
              aria-pressed={moreFilters}
              title="More filters: organization, level, Revised COA"
              onClick={() => setMoreFilters((v) => !v)}
            >
              <SlidersHorizontal className="size-4" />
            </Button>
          </div>
        </div>
        <DataTable
          dense
          columns={columns}
          rows={list.data?.items}
          rowKey={(l) => String(l.id)}
          loading={loading}
          error={list.error ?? fy.error}
          onRetry={list.refetch}
          emptyTitle="No appropriations"
          emptyDescription={search || fundSource || program || allotmentClass || rca || !canManage ? "Adjust the filters." : "Create one or upload a GAA file."}
          caption="Appropriations"
        />
        {list.data && list.data.total > 0 && (
          <div className="border-t border-gray-100">
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPageChange={setPage} pageSizeOptions={[10, 15, 30, 50, 100]} onPageSizeChange={setPerPage} />
          </div>
        )}
      </Card>

      {summary.data && (
        <p className="mt-4 flex items-center gap-2 text-sm text-gray-500">
          <BookOpenCheck className="size-4" />
          {formatNumber(summary.data.linked.lines)} of {formatNumber(summary.data.lines)} FY {fy.year} lines are linked to the Revised Chart of Accounts.
        </p>
      )}

      <LineDetailModal line={selected} onClose={() => setSelected(null)} />
      {fy.id && <AutoLinkAccountsModal open={autoLinking} scope={{ fiscal_year_id: fy.id }} onClose={() => setAutoLinking(false)} title={`Link FY ${fy.year} lines to Revised COA accounts`} />}
      <PromptDialog
        open={!!deleting}
        title={`Delete ${deleting?.appropriation_no}?`}
        description="The line is removed. Its number is not reused."
        confirmLabel="Delete"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await remove(deleting.id).unwrap();
          notify("success", "Appropriation deleted", deleting.appropriation_no);
        }}
      />
    </>
  );
}

/** Stacked bar of the amount per allotment class (registry), with a legend. */
function ClassSummary({
  totals,
  loading,
  registryOf,
}: {
  totals: AppropriationLineTotals | undefined;
  loading: boolean;
  registryOf: (ref: { id: number; code: string } | undefined) => AllotmentRegistryCode | null;
}) {
  const groups = totals?.byClass ?? [];
  const total = totals?.amount ?? 0;
  const colorOf = (g: LineGroupTotal, i: number) => {
    const reg = registryOf(g);
    return reg ? REGISTRY_STYLE[reg].color : FUND_COLORS[(i + 4) % FUND_COLORS.length];
  };
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-gray-900">Appropriation Summary by Allotment Class</h2>
      {loading ? (
        <Skeleton className="mt-5 h-24 w-full" />
      ) : !total ? (
        <p className="mt-4 text-sm text-gray-500">No amounts yet.</p>
      ) : (
        <>
          <div className="mt-5 flex h-10 w-full overflow-hidden rounded-md" role="img" aria-label="Share of the total per allotment class">
            {groups.map((g, i) => {
              const share = (g.amount / total) * 100;
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-center text-sm font-semibold text-white"
                  style={{ width: `${share}%`, backgroundColor: colorOf(g, i) }}
                  title={`${registryOf(g) ?? g.code}: ${formatCurrency(g.amount)}`}
                >
                  {share >= 8 && `${share.toFixed(1)}%`}
                </div>
              );
            })}
          </div>
          <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {groups.map((g, i) => (
              <li key={g.id}>
                <p className="flex items-center gap-2 text-sm font-medium text-gray-700">
                  <span className="size-3 rounded-full" style={{ backgroundColor: colorOf(g, i) }} aria-hidden />
                  <span title={g.description}>{registryOf(g) ?? g.code}</span>
                </p>
                <p className="mt-1 text-sm text-gray-900 tabular-nums">{formatCurrency(g.amount)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** Donut of the amount per fund source, with amounts and shares. */
function FundSummary({ totals, loading }: { totals: AppropriationLineTotals | undefined; loading: boolean }) {
  const groups = totals?.byFund ?? [];
  const total = totals?.amount ?? 0;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-gray-900">Appropriation Summary by Fund Source</h2>
      {loading ? (
        <Skeleton className="mt-5 h-40 w-full" />
      ) : !total ? (
        <p className="mt-4 text-sm text-gray-500">No amounts yet.</p>
      ) : (
        <div className="mt-3 grid items-center gap-4 sm:grid-cols-[11rem_1fr]">
          <DonutChart
            height={176}
            centerValue={formatCompactCurrency(total)}
            centerLabel="Total"
            data={groups.map((g, i) => ({ name: `${g.code} - ${g.description}`, value: g.amount, color: FUND_COLORS[i % FUND_COLORS.length] }))}
          />
          <ul className="space-y-3 text-sm">
            {groups.map((g, i) => (
              <li key={g.id} className="grid grid-cols-[1fr_auto_3.5rem] items-center gap-3">
                <span className="flex min-w-0 items-center gap-2 text-gray-700">
                  <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: FUND_COLORS[i % FUND_COLORS.length] }} aria-hidden />
                  <span className="truncate" title={`${g.code} - ${g.description}`}>
                    {g.code} - {g.description}
                  </span>
                </span>
                <span className="text-gray-900 tabular-nums">{formatCurrency(g.amount)}</span>
                <span className="text-right text-gray-500 tabular-nums">{((g.amount / total) * 100).toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** The line's Revised COA account, code and title together, with a badge when it needs a look. */
function AccountCell({ account, loading }: { account: AppropriationAccount | undefined; loading: boolean }) {
  if (!account) return <span className="text-gray-400">{loading ? "…" : "—"}</span>;
  if (!account.link) return <span className="text-xs text-gray-500">Not linked</span>;
  const shown = account.account ?? { uacs_code: account.link.uacs_code, code: account.link.uacs_code, name: account.link.account_title };
  return (
    <span>
      <span className="block">{rcaLabel(shown)}</span>
      {account.account && <span className="block text-xs text-gray-500">{rcaPath({ ...account.account, group_name: null })}</span>}
      {account.state !== "current" && account.verified && (
        <Badge tone={LINK_STATE_TONE[account.state]} className="mt-1">
          {account.state_label}
        </Badge>
      )}
    </span>
  );
}

function Filter({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
    </div>
  );
}

export function LineDetailModal({ line, onClose }: { line: AppropriationLine | null; onClose: () => void }) {
  const rows: [string, React.ReactNode][] = line
    ? [
        ["Fiscal year", line.fiscal_year?.name ?? "—"],
        ["Organization", line.organization ? `${line.organization.code} – ${line.organization.name}` : "—"],
        ["Level / Type", `${line.level_label} · ${line.type_label}`],
        ["Title", line.title ?? "—"],
        ["Legal reference", line.legal_reference ?? "—"],
        ["Period", `${formatDate(line.effectivity_date)} – ${line.expiry_date ? formatDate(line.expiry_date) : "no set end"}`],
        ["PAP", line.prexc_item ? `${line.prexc_item.code} – ${line.prexc_item.description}` : "—"],
        ["UACS object", line.uacs_object ? `${line.uacs_object.code} – ${line.uacs_object.description}` : "—"],
        ["Fund source", line.fund_source ? `${line.fund_source.code} – ${line.fund_source.description}` : "—"],
        ["Allotment class", line.allotment_class ? `${line.allotment_class.code} – ${line.allotment_class.description}` : "—"],
        ["Amount", formatCurrency(pesos(line.amount))],
        ["Allotted", formatCurrency(pesos(line.allotted_amount))],
        ["Unallotted", formatCurrency(pesos(line.unallotted_amount))],
        [
          "Allotment",
          line.allotment ? (
            <Link href={ROUTES.allotment(line.allotment.id)} className="text-blue-600 hover:underline">
              {line.allotment.allotment_no} <StatusBadge status={line.allotment.status_label} />
            </Link>
          ) : (
            "None yet"
          ),
        ],
        ["Remarks", line.remarks ?? "—"],
        ["Revised COA account", <LineAccount key="rca" id={line.id} />],
      ]
    : [];
  return (
    <Modal open={!!line} onClose={onClose} title={line?.appropriation_no ?? ""} size="lg" footer={<Button onClick={onClose}>Close</Button>}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500">{k}</dt>
            <dd className="text-gray-900">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

/** The line's Revised COA link in the details: the account now, its headings, and what was saved when it differs. */
function LineAccount({ id }: { id: number }) {
  const coa = useGetRevisedCoaStatusQuery();
  const q = useGetAppropriationAccountQuery(id, { skip: !coa.data?.shared });
  if (coa.isLoading || q.isLoading) return <span className="text-gray-400">…</span>;
  if (!coa.data?.shared) return <span className="text-gray-500">The Revised Chart of Accounts isn&apos;t shared with eBudget yet.</span>;
  if (q.error || !q.data) return <span className="text-gray-500">Couldn&apos;t be read.</span>;
  const a = q.data;
  if (!a.link) {
    return (
      <span className="text-gray-600">
        Not linked
        {a.suggestion?.matched && a.suggestion.rca_account && (
          <span className="block text-xs text-gray-500">Matches {rcaLabel(a.suggestion.rca_account)}. Edit the line or use “Link Revised COA accounts”.</span>
        )}
        {a.suggestion && !a.suggestion.matched && a.suggestion.message && <span className="block text-xs text-amber-700">{a.suggestion.message}</span>}
      </span>
    );
  }
  const now = a.account;
  return (
    <span className="space-y-1">
      <span className="block font-medium">{now ? rcaLabel(now) : `${a.link.uacs_code} · ${a.link.account_title}`}</span>
      {a.ancestors && a.ancestors.length > 0 && <span className="block text-xs text-gray-500">{a.ancestors.map((h) => h.name).join(" › ")}</span>}
      {now && (
        <span className="block text-xs text-gray-500">
          {now.level_label ?? "Unleveled"} · COA status {rcaStatusLabel(now.status)}
          {!now.is_active && " · switched off in eNGAS"}
        </span>
      )}
      {a.verified && (
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone={LINK_STATE_TONE[a.state]}>{a.state_label}</Badge>
          {a.state !== "current" && <span className="text-xs text-gray-500">Saved as {a.link.uacs_code} · {a.link.account_title}</span>}
        </span>
      )}
    </span>
  );
}
