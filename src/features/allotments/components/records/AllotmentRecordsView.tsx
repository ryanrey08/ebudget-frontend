"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Download, Eye, FileText, ListChecks, MoreHorizontal, Plus, Search, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { DonutChart } from "@/components/charts/DonutChart";
import { GroupedBarChart } from "@/components/charts/GroupedBarChart";
import { StatCard } from "@/components/shared/StatCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { BackendRequired, MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { REGISTRY_STYLE } from "@/features/appropriations/lines/summary";
import { LookupSelect } from "@/features/master-data/components/LookupSelect";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useCan } from "@/hooks/useCan";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCompactCurrency, formatCurrency, formatNumber } from "@/lib/utils/format";
import { useAppDispatch } from "@/store/hooks";
import { fiscalYearChanged } from "@/store/slices/filtersSlice";
import { useGetAllotmentRecordTotalsQuery, useGetAllotmentRecordsQuery } from "../../services/allotmentRecordsApi";
import { latestTranche, recordAmounts } from "../../records/summary";
import { ALLOTMENT_RECORD_STATUSES, type AllotmentRecord, type AllotmentRecordStatus } from "../../types/records";

/** Released / pending of the tranches the list includes (list rows carry `releases`). */
export function trancheTotals(a: AllotmentRecord) {
  const { released, pending } = recordAmounts(a);
  return { released, pending };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Tab = AllotmentRecordStatus | "" | "for_approval";

/** Allotments (Canva p.9): stat cards, filters, charts, then the list by status. */
export function AllotmentRecordsView() {
  const canManage = useCan("allotments.manage");
  return (
    <>
      <PageHeader
        title="Allotments"
        description="Manage budget allotments and tranche releases based on approved appropriations."
        actions={
          canManage ? (
            <Link href={ROUTES.newAllotment} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700">
              <Plus className="size-4" /> New Allotment
            </Link>
          ) : undefined
        }
      />
      <BackendRequired>
        <RecordsTable />
      </BackendRequired>
    </>
  );
}

function RecordsTable() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const fy = useBackendFiscalYear();
  const [tab, setTab] = useState<Tab>("");
  const [fund, setFund] = useState("");
  const [program, setProgram] = useState("");
  const [allotmentClass, setAllotmentClass] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(searchDraft.trim(), 350);
  useEffect(() => setSearch(debounced), [debounced]);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  useEffect(() => setPage(1), [tab, fund, program, allotmentClass, search, perPage, fy.id]);

  // The backend filters by fiscal year, allotment class, status and search; fund source,
  // PAP and "for approval" are applied here to every allotment of the year (the totals query).
  const clientMode = !!(fund || program || tab === "for_approval");
  const totals = useGetAllotmentRecordTotalsQuery({ fiscal_year_id: fy.id }, { skip: !fy.id });
  const list = useGetAllotmentRecordsQuery(
    {
      fiscal_year_id: fy.id,
      allotment_class_id: allotmentClass ? Number(allotmentClass) : undefined,
      status: tab && tab !== "for_approval" ? tab : undefined,
      search: search || undefined,
      page,
      per_page: perPage,
    },
    { skip: !fy.id || clientMode },
  );
  const t = totals.data;
  const statsLoading = fy.isLoading || (totals.isFetching && !totals.currentData);

  const filtered = useMemo(() => {
    if (!clientMode || !t) return [];
    const q = search.toLowerCase();
    return t.records.filter((a) => {
      const line = a.appropriation;
      if (fund && String(line?.fund_source?.id ?? "") !== fund) return false;
      if (program && String(line?.prexc_item?.id ?? "") !== program) return false;
      if (allotmentClass && String(line?.allotment_class?.id ?? "") !== allotmentClass) return false;
      if (tab === "for_approval" && !(recordAmounts(a).pending > 0)) return false;
      if (tab && tab !== "for_approval" && a.status !== tab) return false;
      if (q && ![a.allotment_no, a.purpose, line?.appropriation_no, line?.title, line?.organization?.code].some((v) => v?.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [clientMode, t, fund, program, allotmentClass, tab, search]);

  const rows = clientMode ? filtered.slice((page - 1) * perPage, page * perPage) : list.data?.items;
  const total = clientMode ? filtered.length : (list.data?.total ?? 0);
  const loading = fy.isLoading || (clientMode ? statsLoading : list.isFetching && !list.currentData);
  const rowNo = (a: AllotmentRecord) => (rows ? rows.indexOf(a) : 0) + (page - 1) * perPage + 1;
  const pct = (part: number, whole: number) => `${whole ? ((part / whole) * 100).toFixed(2) : "0.00"}%`;

  const clear = () => {
    setFund("");
    setProgram("");
    setAllotmentClass("");
    setSearchDraft("");
    setSearch("");
  };

  const exportCsv = () => {
    const source = clientMode
      ? filtered
      : (t?.records ?? []).filter((a) => (!tab || a.status === tab) && (!allotmentClass || String(a.appropriation?.allotment_class?.id ?? "") === allotmentClass));
    downloadCsv(
      `allotments-fy${fy.year}`,
      toCsv(
        ["Allotment No.", "Appropriation No.", "Org Code", "Program/Activity", "Allotment Class", "Tranche", "Allotment Amount", "Released Amount", "Balance", "Status"],
        source.map((a) => {
          const x = recordAmounts(a);
          return [
            a.allotment_no,
            a.appropriation?.appropriation_no,
            a.appropriation?.organization?.code,
            a.appropriation?.prexc_item?.description,
            a.appropriation?.allotment_class?.registry_code ?? a.appropriation?.allotment_class?.code,
            latestTranche(a),
            x.amount.toFixed(2),
            x.released.toFixed(2),
            x.balance.toFixed(2),
            a.status_label,
          ];
        }),
      ),
    );
  };

  const columns: Column<AllotmentRecord>[] = [
    { key: "n", header: "#", hideBelow: "sm", cell: (a) => <span className="text-gray-500 tabular-nums">{rowNo(a)}</span> },
    { key: "no", header: "Allotment No.", cell: (a) => <span className="font-medium whitespace-nowrap text-gray-900">{a.allotment_no}</span> },
    { key: "line", header: "Appropriation No.", hideBelow: "md", cell: (a) => <span className="whitespace-nowrap">{a.appropriation?.appropriation_no ?? `#${a.appropriation_id}`}</span> },
    { key: "org", header: "Org Code", hideBelow: "xl", cell: (a) => <span className="whitespace-nowrap tabular-nums">{a.appropriation?.organization?.code ?? "—"}</span> },
    {
      key: "pap",
      header: "Program/Activity",
      hideBelow: "md",
      className: "min-w-40",
      cell: (a) => <span title={a.purpose}>{a.appropriation?.prexc_item?.description ?? a.purpose}</span>,
    },
    {
      key: "class",
      header: "Allotment Class",
      align: "center",
      hideBelow: "sm",
      cell: (a) => {
        const c = a.appropriation?.allotment_class;
        return c ? (
          <span title={`${c.code} – ${c.description}`}>
            <Badge tone={REGISTRY_STYLE[c.registry_code]?.tone ?? "gray"}>{c.registry_code}</Badge>
          </span>
        ) : (
          "—"
        );
      },
    },
    { key: "tranche", header: "Tranche", align: "center", hideBelow: "lg", cell: (a) => latestTranche(a) },
    { key: "amount", header: "Allotment Amount", align: "right", cell: (a) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(recordAmounts(a).amount)}</span> },
    { key: "released", header: "Released Amount", align: "right", hideBelow: "lg", cell: (a) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(recordAmounts(a).released)}</span> },
    { key: "balance", header: "Balance", align: "right", hideBelow: "xl", cell: (a) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(recordAmounts(a).balance)}</span> },
    {
      key: "status",
      header: "Status",
      align: "center",
      cell: (a) => (recordAmounts(a).pending > 0 && a.status !== "cancelled" ? <Badge tone="purple">For Approval</Badge> : <StatusBadge status={a.status_label} />),
    },
    {
      key: "actions",
      header: "Actions",
      align: "center",
      hideBelow: "sm",
      cell: (a) => (
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenu
            label={`Actions for ${a.allotment_no}`}
            triggerClassName="rounded-md border border-gray-200 px-2 py-0.5 text-gray-600 hover:bg-gray-100"
            trigger={<MoreHorizontal className="size-4" />}
            items={[{ label: "View details", icon: Eye, href: ROUTES.allotment(a.id) }]}
          />
        </span>
      ),
    },
  ];

  if (fy.missing) return <MissingFiscalYear year={fy.year} />;

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "", label: "All Allotments", count: t?.count },
    ...ALLOTMENT_RECORD_STATUSES.map((s) => ({ value: s.value as Tab, label: s.label, count: t?.byStatus[s.value] ?? 0 })),
    { value: "for_approval", label: "For Approval", count: t?.forApproval },
  ];

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 sm:gap-4 2xl:grid-cols-4">
        <StatCard label="Total Allotments" value={formatCurrency(t?.amount ?? 0)} caption={`FY ${fy.year}, excluding cancelled`} icon={Wallet} iconTone="red" loading={statsLoading} />
        <StatCard label="Released Allotments" value={formatCurrency(t?.released ?? 0)} caption={`${pct(t?.released ?? 0, t?.amount ?? 0)} of Total Allotments`} icon={FileText} iconTone="blue" loading={statsLoading} />
        <StatCard label="Unreleased Allotments" value={formatCurrency(t?.unreleased ?? 0)} caption={`${pct(t?.unreleased ?? 0, t?.amount ?? 0)} of Total Allotments`} icon={Clock} iconTone="green" loading={statsLoading} />
        <StatCard label="Number of Allotments" value={formatNumber(t?.count ?? 0)} caption="All Programs/Activities" icon={ListChecks} iconTone="dark" loading={statsLoading} />
      </div>

      <Card className="mb-5 p-4">
        <form
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,11rem))_minmax(0,1fr)_auto] xl:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft.trim());
          }}
        >
          <Filter label="Fiscal Year" id="al-fy">
            <Select
              id="al-fy"
              value={String(fy.year)}
              onChange={(e) => dispatch(fiscalYearChanged(Number(e.target.value)))}
              options={(fy.all.length ? fy.all : [{ year: fy.year, name: String(fy.year) }]).map((y) => ({ value: String(y.year), label: String(y.year) }))}
            />
          </Filter>
          <Filter label="Fund Source" id="al-fund">
            <LookupSelect id="al-fund" kind="fund" value={fund} onChange={setFund} placeholder="All" />
          </Filter>
          <Filter label="Program/Activity" id="al-pap">
            <LookupSelect id="al-pap" kind="prexc" value={program} onChange={setProgram} placeholder="All" />
          </Filter>
          <Filter label="Allotment Class" id="al-class">
            <LookupSelect id="al-class" kind="class" value={allotmentClass} onChange={setAllotmentClass} placeholder="All" />
          </Filter>
          <div className="sm:col-span-2 xl:col-span-1">
            <label htmlFor="al-search" className="sr-only">
              Search
            </label>
            <Input
              id="al-search"
              type="search"
              maxLength={100}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search by Allotment No., Org Code, Description…"
              leftIcon={<Search className="size-4" />}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:flex xl:col-span-1">
            <Button type="submit">
              <Search className="size-4" /> Search
            </Button>
            <Button variant="outline" onClick={clear}>
              Clear
            </Button>
          </div>
        </form>
      </Card>

      <div className="mb-5 grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card className="min-w-0 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-gray-900">Allotment Releases by Month</h2>
          {statsLoading ? (
            <Skeleton className="mt-4 h-64 w-full" />
          ) : (
            <div className="mt-3">
              <GroupedBarChart
                height={250}
                categoryKey="month"
                data={(t?.byMonth ?? []).map((m) => ({ month: MONTHS[m.month], allotted: m.allotted, released: m.released, unreleased: m.unreleased }))}
                series={[
                  { key: "allotted", label: "Allotted", color: "#2563eb" },
                  { key: "released", label: "Released", color: "#dc2626" },
                  { key: "unreleased", label: "Unreleased", color: "#16a34a" },
                ]}
              />
            </div>
          )}
        </Card>
        <Card className="min-w-0 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-gray-900">Allotment by Class</h2>
          {statsLoading ? (
            <Skeleton className="mt-4 h-56 w-full" />
          ) : !t?.amount ? (
            <p className="mt-4 text-sm text-gray-500">No allotments yet.</p>
          ) : (
            <div className="mt-3 grid items-center gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <DonutChart
                height={200}
                centerValue={formatCompactCurrency(t.amount)}
                centerLabel="Total Allotments"
                data={t.byClass.map((c) => ({ name: c.registry, value: c.amount, color: REGISTRY_STYLE[c.registry]?.color ?? "#64748b" }))}
              />
              <ul className="space-y-3 text-sm">
                {t.byClass.map((c) => (
                  <li key={c.registry} className="grid grid-cols-[minmax(0,1fr)_3.5rem_auto] items-center gap-2 sm:gap-3">
                    <span className="flex items-center gap-2 font-medium text-gray-700">
                      <span className="size-3 rounded-full" style={{ backgroundColor: REGISTRY_STYLE[c.registry]?.color }} aria-hidden />
                      {c.registry}
                    </span>
                    <span className="text-right text-gray-500 tabular-nums">{((c.amount / t.amount) * 100).toFixed(1)}%</span>
                    <span className="text-right text-gray-900 tabular-nums">{formatCurrency(c.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-end justify-between gap-3 border-b border-gray-200 px-4 pt-3">
          <div role="tablist" aria-label="Allotment status" className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {tabs.map((x) => (
              <button
                key={x.value || "all"}
                role="tab"
                type="button"
                aria-selected={x.value === tab}
                onClick={() => setTab(x.value)}
                className={cn(
                  "border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap transition-colors",
                  x.value === tab ? "border-brand-600 text-brand-700" : "border-transparent text-gray-600 hover:text-gray-900",
                )}
              >
                {x.label}
                {x.count !== undefined && ` (${formatNumber(x.count)})`}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 gap-2 pb-3">
            <Button variant="outline" className="h-9" onClick={exportCsv} disabled={!t?.records.length} aria-label="Export CSV">
              <Download className="size-4" /> <span className="hidden sm:inline">Export</span>
            </Button>
          </div>
        </div>
        <DataTable
          dense
          columns={columns}
          rows={rows}
          rowKey={(a) => a.id}
          loading={loading}
          error={(clientMode ? totals.error : list.error) ?? fy.error}
          onRetry={clientMode ? totals.refetch : list.refetch}
          onRowClick={(a) => router.push(ROUTES.allotment(a.id))}
          emptyTitle="No allotments"
          emptyDescription={clientMode || search ? "Adjust the filters." : "Create one from an appropriation line."}
          caption="Allotments"
        />
        {total > 0 && (
          <div className="border-t border-gray-100">
            <Pagination page={page} pageSize={perPage} total={total} onPageChange={setPage} pageSizeOptions={[10, 15, 30, 50, 100]} onPageSizeChange={setPerPage} />
          </div>
        )}
      </Card>
    </>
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
