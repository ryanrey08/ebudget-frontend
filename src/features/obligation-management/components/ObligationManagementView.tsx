"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, ClipboardList, Download, Eye, Hourglass, MoreHorizontal, Pencil, Plus, Search, Trash2, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { DataTable, type Column } from "@/components/tables/DataTable";
import { StatCard } from "@/components/shared/StatCard";
import { BackendRequired, MissingFiscalYear } from "@/components/backend/DataSourceNotice";
import { PromptDialog } from "@/components/backend/PromptDialog";
import { LookupSelect } from "@/features/master-data/components/LookupSelect";
import { useGetAllotmentRecordTotalsQuery, useGetAllotmentClassSummaryQuery } from "@/features/allotments/services/allotmentRecordsApi";
import { useBackendFiscalYear } from "@/hooks/useBackendFiscalYear";
import { useCan } from "@/hooks/useCan";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useNotify } from "@/hooks/useNotify";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils/cn";
import { downloadCsv, toCsv } from "@/lib/utils/csv";
import { formatCurrency, formatDate, formatPercent, safeRatio } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import { useDeleteObligationRecordMutation, useGetObligationRecordTotalsQuery, useGetObligationRecordsQuery } from "../services/obligationRecordsApi";
import { obligationAmount } from "../records/summary";
import { OBLIGATION_RECORD_STATUSES, obligationCan, type ObligationRecord, type ObligationRecordStatus } from "../types/records";
import { ObligationCharts } from "./ObligationCharts";
import { ObligationStatusBadge } from "./ObligationStatusBadge";

/** Obligations (ORS) of the header's fiscal year: GET /obligations with its filters and grand total. */
export function ObligationManagementView() {
  const canManage = useCan("obligations.manage");
  return (
    <>
      <PageHeader
        title="Obligation Management"
        description="Monitor, encode and manage obligations against released allotments."
        actions={
          canManage ? (
            <Link href={ROUTES.newObligation} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700">
              <Plus className="size-4" /> New Obligation
            </Link>
          ) : undefined
        }
      />
      <BackendRequired>
        <ObligationList />
      </BackendRequired>
    </>
  );
}

function ObligationList() {
  const router = useRouter();
  const notify = useNotify();
  const canManage = useCan("obligations.manage");
  const fy = useBackendFiscalYear();
  const [status, setStatus] = useState<ObligationRecordStatus | "">("");
  const [allotmentId, setAllotmentId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(searchDraft.trim(), 350);
  useEffect(() => setSearch(debounced), [debounced]);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<ObligationRecord | null>(null);
  useEffect(() => setPage(1), [status, allotmentId, organizationId, search, perPage, fy.id]);

  const filters = {
    fiscal_year_id: fy.id,
    allotment_id: allotmentId || undefined,
    organization_id: organizationId ? Number(organizationId) : undefined,
    search: search || undefined,
  };
  const list = useGetObligationRecordsQuery({ ...filters, status: status || undefined, page, per_page: perPage }, { skip: !fy.id });
  // Every obligation of the filters (all statuses): tab counts, charts and export.
  const totals = useGetObligationRecordTotalsQuery(filters, { skip: !fy.id });
  const summary = useGetAllotmentClassSummaryQuery({ fiscal_year_id: fy.id ?? "" }, { skip: !fy.id });
  const allotments = useGetAllotmentRecordTotalsQuery({ fiscal_year_id: fy.id }, { skip: !fy.id });
  const [remove] = useDeleteObligationRecordMutation();

  const t = totals.data;
  const s = summary.data?.totals;
  const statsLoading = fy.isLoading || (summary.isFetching && !summary.currentData) || (totals.isFetching && !totals.currentData);
  const allotted = pesos(s?.allotted_amount);
  const obligated = pesos(s?.obligated_amount);
  const pending = pesos(s?.pending_obligation_amount);
  const holding = obligated + pending;

  const reset = () => {
    setStatus("");
    setAllotmentId("");
    setOrganizationId("");
    setSearchDraft("");
    setSearch("");
    setSelected(new Set());
  };

  const exportRows = (onlySelected: boolean) => {
    const rows = (t?.records ?? []).filter((o) => (!status || o.status === status) && (!onlySelected || selected.has(o.id)));
    downloadCsv(
      `ebudget-obligations-fy${fy.year}`,
      toCsv(
        ["Obligation No.", "Date", "Allotment No.", "Tranche", "Responsibility Center", "Payee", "Particulars", "PR No.", "PO No.", "Total Amount", "Status"],
        rows.map((o) => [
          o.obligation_no,
          o.obligation_date,
          o.allotment?.allotment_no,
          o.allotment_release?.tranche_label ?? "Whole allotment",
          o.organization ? `${o.organization.code} ${o.organization.name}` : "",
          o.payee.name,
          o.particulars,
          o.pr_no,
          o.po_no,
          obligationAmount(o).toFixed(2),
          o.status_label,
        ]),
      ),
    );
  };

  const items = list.data?.items;
  const allOnPage = !!items?.length && items.every((o) => selected.has(o.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const columns = useMemo<Column<ObligationRecord>[]>(
    () => [
      {
        key: "select",
        hideBelow: "sm",
        header: (
          <input
            type="checkbox"
            aria-label="Select all on this page"
            className="size-4 accent-brand-600"
            checked={allOnPage}
            onChange={() =>
              setSelected((prev) => {
                const next = new Set(prev);
                items?.forEach((o) => (allOnPage ? next.delete(o.id) : next.add(o.id)));
                return next;
              })
            }
          />
        ),
        cell: (o) => (
          <span onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" aria-label={`Select ${o.obligation_no}`} className="size-4 accent-brand-600" checked={selected.has(o.id)} onChange={() => toggle(o.id)} />
          </span>
        ),
      },
      {
        key: "no",
        header: "Obligation No.",
        cell: (o) => (
          <Link href={ROUTES.obligation(o.id)} onClick={(e) => e.stopPropagation()} className="whitespace-nowrap text-blue-700 underline-offset-2 hover:underline">
            {o.obligation_no}
          </Link>
        ),
      },
      { key: "date", header: "Date", hideBelow: "md", cell: (o) => <span className="whitespace-nowrap">{formatDate(o.obligation_date)}</span> },
      {
        key: "allotment",
        header: "Allotment No.",
        hideBelow: "lg",
        cell: (o) => (
          <span className="whitespace-nowrap">
            {o.allotment?.allotment_no ?? "—"}
            <span className="block text-xs text-gray-500">{o.allotment_release?.tranche_label ?? "Whole allotment"}</span>
          </span>
        ),
      },
      { key: "org", header: "Responsibility Center", hideBelow: "xl", cell: (o) => <span title={o.organization?.name}>{o.organization?.code ?? "—"}</span> },
      {
        key: "particulars",
        header: "Particulars / Payee",
        hideBelow: "md",
        className: "min-w-52",
        cell: (o) => (
          <span>
            {o.particulars}
            <span className="block text-xs text-gray-500">{o.payee.name}</span>
          </span>
        ),
      },
      { key: "amount", header: "Total Amount", align: "right", cell: (o) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(obligationAmount(o))}</span> },
      {
        key: "status",
        header: "Status",
        align: "center",
        cell: (o) => (
          <span title={o.status === "pending" && o.approval?.current_step ? `Waiting for ${o.approval.current_step.user?.name ?? "the approver"}, ${o.approval.current_step.name}` : undefined}>
            <ObligationStatusBadge status={o.status} label={o.status_label} />
          </span>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        align: "center",
        hideBelow: "sm",
        cell: (o) => {
          const can = obligationCan(o);
          return (
            <span className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
              <Link href={ROUTES.obligation(o.id)} className="rounded p-1.5 text-gray-700 hover:bg-gray-100" aria-label={`View ${o.obligation_no}`}>
                <Eye className="size-4" />
              </Link>
              {canManage && can.edit ? (
                <Link href={ROUTES.editObligation(o.id)} className="rounded p-1.5 text-gray-700 hover:bg-gray-100" aria-label={`Edit ${o.obligation_no}`}>
                  <Pencil className="size-4" />
                </Link>
              ) : (
                <span className="cursor-not-allowed rounded p-1.5 text-gray-300" title="Only draft or rejected obligations can be edited">
                  <Pencil className="size-4" aria-hidden />
                </span>
              )}
              <DropdownMenu
                label={`More actions for ${o.obligation_no}`}
                triggerClassName="rounded p-1.5 text-gray-700 hover:bg-gray-100"
                trigger={<MoreHorizontal className="size-4" />}
                items={[
                  { label: o.status === "pending" ? "Open approval" : "View details", icon: Eye, href: o.status === "pending" && o.approval ? ROUTES.approvalRequest(o.approval.id) : ROUTES.obligation(o.id) },
                  { label: "Delete", icon: Trash2, danger: true, disabled: !canManage || !can.delete, onSelect: () => setDeleting(o) },
                ]}
              />
            </span>
          );
        },
      },
    ],
    [items, selected, allOnPage, canManage],
  );
  if (fy.missing) return <MissingFiscalYear year={fy.year} />;

  const tabs: { value: ObligationRecordStatus | ""; label: string; count?: number }[] = [
    { value: "", label: "All", count: t?.count },
    ...OBLIGATION_RECORD_STATUSES.map((x) => ({ value: x.value, label: x.label, count: t?.byStatus[x.value].count })),
  ];

  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 sm:gap-4 2xl:grid-cols-4">
        <StatCard
          label="Total Obligations"
          value={formatCurrency(holding)}
          caption={`Pending and obligated · ${formatPercent(safeRatio(holding, allotted))} of Allotments`}
          icon={ClipboardList}
          iconTone="red"
          progress={{ value: safeRatio(holding, allotted), tone: "red" }}
          loading={statsLoading}
        />
        <StatCard
          label="Obligated Amount"
          value={formatCurrency(obligated)}
          caption={s?.utilization_rate ? `${s.utilization_rate}% utilization of allotments` : "—"}
          icon={CheckCircle2}
          iconTone="green"
          progress={{ value: safeRatio(obligated, allotted), tone: "green" }}
          loading={statsLoading}
        />
        <StatCard
          label="Pending Approval"
          value={formatCurrency(pending)}
          caption={`${t?.byStatus.pending.count ?? 0} obligation(s) awaiting approval`}
          icon={Hourglass}
          iconTone="amber"
          progress={{ value: safeRatio(pending, holding), tone: "amber" }}
          loading={statsLoading}
        />
        <StatCard
          label="Unobligated Balance"
          value={formatCurrency(pesos(s?.unobligated_balance))}
          caption={`Of ${formatCurrency(allotted)} allotted`}
          icon={Wallet}
          iconTone="blue"
          progress={{ value: safeRatio(pesos(s?.unobligated_balance), allotted), tone: "blue" }}
          loading={statsLoading}
        />
      </div>

      <div className="mb-5">
        <ObligationCharts totals={t} byClass={summary.data?.by_allotment_class} loading={statsLoading} />
      </div>

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 sm:px-5">
          <h2 className="text-lg font-semibold text-gray-900">Obligation List</h2>
          <Tabs label="Obligation status" className="mt-1 border-b-0" value={status} onChange={setStatus} items={tabs} />
        </div>

        <form
          className="grid gap-3 border-y border-gray-100 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-[minmax(0,14rem)_minmax(0,16rem)_minmax(0,1fr)_auto] xl:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchDraft.trim());
          }}
        >
          <Select
            aria-label="Allotment"
            value={allotmentId}
            placeholder="All Allotments"
            onChange={(e) => setAllotmentId(e.target.value)}
            options={(allotments.data?.records ?? []).map((a) => ({ value: a.id, label: `${a.allotment_no} · ${a.appropriation?.allotment_class?.registry_code ?? ""}` }))}
          />
          <LookupSelect id="obl-org" kind="organization" value={organizationId} onChange={setOrganizationId} placeholder="All Responsibility Centers" />
          <div className="sm:col-span-2 xl:col-span-1">
            <label htmlFor="obligation-search" className="sr-only">
              Search obligations
            </label>
            <Input
              id="obligation-search"
              type="search"
              maxLength={100}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search obligation no., payee, particulars, PR or PO no.…"
              leftIcon={<Search className="size-4" />}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:flex xl:col-span-1">
            <Button type="submit">
              <Search className="size-4" /> Search
            </Button>
            <Button variant="outline" onClick={reset}>
              Reset
            </Button>
          </div>
        </form>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-3 bg-blue-50 px-5 py-2.5 text-sm text-blue-900">
            {selected.size} selected
            <Button size="sm" variant="outline" onClick={() => exportRows(true)} disabled={!t}>
              <Download className="size-4" /> Export selected
            </Button>
            <button type="button" className="text-xs font-medium hover:underline" onClick={() => setSelected(new Set())}>
              Clear selection
            </button>
          </div>
        )}

        <DataTable
          dense
          columns={columns}
          rows={items}
          rowKey={(o) => o.id}
          loading={fy.isLoading || (list.isFetching && !list.currentData)}
          error={list.error ?? fy.error}
          onRetry={list.refetch}
          onRowClick={(o) => router.push(ROUTES.obligation(o.id))}
          rowClassName={(o) => cn(selected.has(o.id) && "bg-blue-50/50")}
          emptyTitle="No obligations found"
          emptyDescription={search || allotmentId || organizationId || status ? "Adjust the filters." : "Create one against a released allotment."}
          caption="Obligations"
        />
        {list.data && list.data.total > 0 && (
          <>
            <div className="flex justify-end border-t border-gray-100 bg-blue-50/60 px-5 py-2.5 text-sm font-semibold text-gray-900">
              <span>
                Total ({list.data.total} matching):{" "}
                <span className="tabular-nums">{formatCurrency(pesos(list.data.meta?.total_amount as string | undefined))}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between border-t border-gray-100">
              <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPageChange={setPage} pageSizeOptions={[10, 15, 30, 50, 100]} onPageSizeChange={setPerPage} />
              <div className="px-5 pb-3 sm:pb-0">
                <Button variant="outline" size="sm" onClick={() => exportRows(false)} disabled={!t}>
                  <Download className="size-4" /> Export CSV
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <PromptDialog
        open={!!deleting}
        title={deleting ? `Delete ${deleting.obligation_no}?` : ""}
        description="Removes this draft with its items and documents. Only a draft never submitted can be deleted."
        confirmLabel="Delete"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await remove(deleting.id).unwrap();
          notify("success", "Obligation deleted", deleting.obligation_no);
        }}
      />
    </>
  );
}
