"use client";

import { useMemo, useState } from "react";
import { BookOpenCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormAlert } from "@/components/forms/FormAlert";
import { ResourceManager, type ResourceConfig } from "@/components/backend/ResourceManager";
import { useCan } from "@/hooks/useCan";
import { isBackendData } from "@/config/api.config";
import { getErrorMessage } from "@/lib/api/error-handler";
import { formatNumber } from "@/lib/utils/format";
import { useGetUacsObjectAccountsQuery } from "@/features/appropriations/services/revisedCoaApi";
import { rcaPath, type UacsObjectAccount } from "@/features/appropriations/types/revisedCoa";
import { useCreateUacsObjectMutation, useDeleteUacsObjectMutation, useGetUacsObjectQuery, useGetUacsObjectsQuery, useUpdateUacsObjectMutation } from "../services/masterDataApi";
import type { UacsObject, UacsObjectQuery, UacsObjectRcaMatch } from "../types";
import { activeColumn, activeField, codeListQuery, loose } from "./MasterDataViews";
import { AddFromRevisedCoaModal } from "./AddFromRevisedCoaModal";
import { UacsObjectAccountHint } from "./UacsObjectAccountHint";

/** A UACS object with its Revised COA account, once that has loaded. */
type UacsRow = UacsObject & { rca?: UacsObjectAccount };

const RCA_MATCH_OPTIONS: { value: UacsObjectRcaMatch; label: string }[] = [
  { value: "matched", label: "Matched" },
  { value: "title_mismatch", label: "Title mismatch" },
  { value: "not_found", label: "Not in the Revised COA" },
  { value: "heading", label: "Heading account" },
  { value: "inactive", label: "Inactive account" },
];

/** The page's UACS objects, each with how it compares with the Revised COA. */
function useUacsRows(query: UacsObjectQuery) {
  const list = useGetUacsObjectsQuery(query);
  const ids = list.data?.items.map((o) => o.id) ?? [];
  const accounts = useGetUacsObjectAccountsQuery(ids, { skip: !ids.length });
  const byId = new Map(accounts.data?.data.map((a) => [a.uacs_object_id, a]));
  const merge = (page: typeof list.data) => page && { ...page, items: page.items.map((o): UacsRow => ({ ...o, rca: byId.get(o.id) })) };
  return { data: merge(list.data), currentData: merge(list.currentData), isFetching: list.isFetching, error: list.error, refetch: list.refetch };
}

/**
 * UACS objects, and how each compares with the Revised COA account of the
 * same code. An appropriation line can take an account only when eBudget has
 * a UACS object with its code and title, so this is where those are added and
 * corrected. While the Revised COA can't be read, the page works without it.
 */
export function UacsObjectsView() {
  const canManage = useCan("uacs_objects.manage");
  const [adding, setAdding] = useState(false);
  const overview = useGetUacsObjectAccountsQuery([], { skip: !isBackendData() });
  const summary = overview.data?.summary;
  const available = !!summary && !overview.error;

  const config = useMemo<ResourceConfig<UacsRow, UacsObjectQuery>>(
    () => ({
      title: "UACS Objects",
      description: "Object codes of the Unified Accounts Code Structure (UACS_OBJ_CD / UACS_OBJ_DSC), checked against the Revised Chart of Accounts.",
      singular: "UACS object",
      permissions: { view: "uacs_objects.view", manage: "uacs_objects.manage" },
      useList: useUacsRows,
      useCreate: loose(useCreateUacsObjectMutation),
      useUpdate: loose(useUpdateUacsObjectMutation),
      useDelete: loose(useDeleteUacsObjectMutation),
      useGet: useGetUacsObjectQuery,
      columns: [
        { key: "code", header: "Object Code", cell: (r) => <span className="font-medium tabular-nums">{r.code}</span> },
        { key: "description", header: "Description", cell: (r) => r.description },
        ...(available ? [{ key: "rca", header: "Revised COA", className: "min-w-56", cell: (r: UacsRow) => <RcaCell rca={r.rca} /> }] : []),
        activeColumn<UacsRow>(),
      ],
      fields: [
        { name: "code", label: "Object code", type: "text", required: true, max: 20 },
        { name: "description", label: "Description", type: "text", required: true, max: 255, wide: true },
        activeField,
      ],
      toForm: (r) => ({ code: r.code, description: r.description, is_active: r.is_active }),
      buildQuery: ({ filter, ...rest }) => ({ ...codeListQuery(rest), rca_match: available ? ((filter || undefined) as UacsObjectRcaMatch | undefined) : undefined }),
      search: { placeholder: "Code or description" },
      activeFilter: true,
      extraFilter: available ? { label: "Revised COA", options: RCA_MATCH_OPTIONS } : undefined,
      rowLabel: (r) => r.code,
      toolbar: available ? (
        <Button variant="outline" onClick={() => setAdding(true)}>
          <BookOpenCheck className="size-4" /> Add from Revised COA
        </Button>
      ) : undefined,
      formExtra: available ? ({ mode, row, values, set }) => <UacsObjectAccountHint mode={mode} row={row} code={String(values.code ?? "")} description={String(values.description ?? "")} onFill={set} /> : undefined,
      above: summary && !overview.error ? (
        <Card className="mb-5 flex flex-wrap gap-x-8 gap-y-2 px-5 py-3 text-sm text-gray-700">
          <span>
            <strong className="text-gray-900">{formatNumber(summary.matched)}</strong> of {formatNumber(summary.uacs_objects)} UACS objects match the Revised COA
          </span>
          <span>
            {summary.accounts_without_object ? (
              <>
                <strong className="text-gray-900">{formatNumber(summary.accounts_without_object)}</strong> usable accounts have no UACS object yet, so appropriation lines can&apos;t use them
              </>
            ) : (
              "Every usable account has a UACS object"
            )}
          </span>
        </Card>
      ) : overview.error ? (
        <div className="mb-5">
          <FormAlert tone="info">The comparison with the Revised Chart of Accounts isn&apos;t shown: {getErrorMessage(overview.error)}</FormAlert>
        </div>
      ) : undefined,
    }),
    [available, summary, overview.error],
  );

  return (
    <>
      <ResourceManager config={config} />
      {canManage && adding && <AddFromRevisedCoaModal onClose={() => setAdding(false)} />}
    </>
  );
}

function RcaCell({ rca }: { rca?: UacsObjectAccount }) {
  if (!rca) return <span className="text-gray-400">…</span>;
  const { match, account } = rca;
  return (
    <span className="block" title={match.message ?? undefined}>
      <Badge tone={match.matched ? "green" : "amber"}>{match.status_label}</Badge>
      {account && !match.matched && <span className="mt-1 block text-xs text-gray-700">{account.name}</span>}
      {account && <span className="mt-1 block text-xs text-gray-500">{rcaPath(account)}</span>}
    </span>
  );
}
