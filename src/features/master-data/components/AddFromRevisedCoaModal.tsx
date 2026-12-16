"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { FormAlert } from "@/components/forms/FormAlert";
import { useCan } from "@/hooks/useCan";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage } from "@/lib/api/error-handler";
import { formatNumber } from "@/lib/utils/format";
import { classificationOptions, groupOptions } from "@/features/appropriations/components/revised-coa/headings";
import { refreshUacsObjects, useAddNextUacsObjectsMutation, useAddUacsObjectsFromAccountsMutation, useGetRevisedCoaTreeQuery, useGetUacsObjectAccountCandidatesQuery } from "@/features/appropriations/services/revisedCoaApi";
import { useAppDispatch } from "@/store/hooks";
import { rcaPath, rcaStatusLabel, type AddFromAccountsResult } from "@/features/appropriations/types/revisedCoa";

/** The backend's limit for one request. */
const MAX_SELECTED = 200;

/**
 * Adds UACS objects for chosen Revised COA accounts, with the account's own
 * code and title. Lists only usable accounts eBudget has no object for; the
 * selection is kept across pages and filters. "Add all" adds everything the
 * filters show, in batches.
 */
export function AddFromRevisedCoaModal({ onClose }: { onClose: () => void }) {
  const notify = useNotify();
  const [draft, setDraft] = useState("");
  const search = useDebouncedValue(draft.trim(), 300);
  const [classification, setClassification] = useState("");
  const [group, setGroup] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [add, added] = useAddUacsObjectsFromAccountsMutation();
  const [addNext] = useAddNextUacsObjectsMutation();
  const dispatch = useAppDispatch();
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [skipped, setSkipped] = useState<{ added: number; items: AddFromAccountsResult["skipped"] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const busy = added.isLoading || !!progress;

  // The headings come from the Revised COA routes, which need appropriations.view.
  const tree = useGetRevisedCoaTreeQuery(undefined, { skip: !useCan("appropriations.view") });
  const classifications = useMemo(() => classificationOptions(tree.data ?? []), [tree.data]);
  const groups = useMemo(() => groupOptions(tree.data ?? [], classification ? Number(classification) : undefined), [tree.data, classification]);

  useEffect(() => setPage(1), [search, classification, group, perPage]);
  // "Add all" was confirmed for the filters shown then.
  useEffect(() => setConfirming(false), [draft, classification, group]);
  const filters = {
    search: search || undefined,
    account_type_id: classification ? Number(classification) : undefined,
    parent_id: group ? Number(group) : undefined,
  };
  const filtered = !!(search || classification || group);
  const list = useGetUacsObjectAccountCandidatesQuery({
    ...filters,
    page,
    per_page: perPage,
    sort: "uacs_code",
  });
  const accounts = list.data?.items ?? [];
  const pageSelected = accounts.length > 0 && accounts.every((a) => selected.has(a.id));
  const tooMany = selected.size > MAX_SELECTED;
  // Undefined while the count doesn't belong to the filters on screen.
  const total = list.isFetching || list.error || draft.trim() !== search ? undefined : list.data?.total;

  const toggle = (ids: number[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const finish = (count: number, items: AddFromAccountsResult["skipped"]) => {
    setSelected(new Set());
    if (count) notify("success", `${formatNumber(count)} UACS object${count === 1 ? "" : "s"} added`);
    if (items.length) setSkipped({ added: count, items });
    else onClose();
  };

  const submit = async () => {
    setError(null);
    setSkipped(null);
    try {
      const result = await add([...selected]).unwrap();
      finish(result.created.length, result.skipped);
    } catch (e) {
      setError(e);
    }
  };

  const submitAll = async () => {
    if (!total) return;
    setConfirming(false);
    setError(null);
    setSkipped(null);
    let count = 0;
    const items: AddFromAccountsResult["skipped"] = [];
    setProgress({ done: 0, total });
    try {
      for (;;) {
        const batch = await addNext(filters).unwrap();
        count += batch.created.length;
        items.push(...batch.skipped);
        setProgress({ done: count, total });
        if (!batch.remaining || !batch.created.length) break;
      }
      finish(count, items);
    } catch (e) {
      setError(e);
      if (count) {
        notify("info", `${formatNumber(count)} of ${formatNumber(total)} UACS objects were added before the error`);
        dispatch(refreshUacsObjects());
      }
    } finally {
      setProgress(null);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Add UACS objects from the Revised COA"
      description="Accounts eBudget has no UACS object for. Each one is added with the account's own code and title."
      size="xl"
      footer={
        <>
          <span className="mr-auto text-sm text-gray-600" aria-live="polite">
            {progress ? `Added ${formatNumber(progress.done)} of ${formatNumber(progress.total)}…` : `${formatNumber(selected.size)} selected`}
            {tooMany && <span className="text-red-600"> (at most {MAX_SELECTED} at a time)</span>}
          </span>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button variant="outline" onClick={() => setConfirming(true)} loading={!!progress} disabled={busy || !total || confirming}>
            Add all{total ? ` ${formatNumber(total)}` : ""}
            {filtered && " shown"}
          </Button>
          <Button onClick={submit} loading={added.isLoading} disabled={busy || !selected.size || tooMany}>
            Add {formatNumber(selected.size)} selected
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {confirming && !!total && (
          <FormAlert tone="info">
            <p>
              Add {filtered ? `the ${formatNumber(total)} accounts that match your filters` : `all ${formatNumber(total)} accounts`} as active UACS objects? They can only be removed one at a time.
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={submitAll}>
                Yes, add {formatNumber(total)}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </FormAlert>
        )}
        {!!error && <FormAlert>{getErrorMessage(error)}</FormAlert>}
        {skipped && (
          <FormAlert tone="info">
            {formatNumber(skipped.added)} added. These were skipped:
            <ul className="mt-1 max-h-40 list-disc overflow-auto pl-5">
              {skipped.items.map((s) => (
                <li key={s.rca_account_id}>
                  {s.account ?? `Account ${s.rca_account_id}`}: {s.reason}
                </li>
              ))}
            </ul>
          </FormAlert>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          <Input type="search" aria-label="Search the Revised Chart of Accounts" placeholder="UACS code or account title" value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} />
          {classifications.length > 0 && (
            <>
              <Select
                aria-label="Account classification"
                value={classification}
                placeholder="All classifications"
                options={classifications}
                onChange={(e) => {
                  setClassification(e.target.value);
                  setGroup("");
                }}
              />
              <Select aria-label="Account group" value={group} placeholder="All account groups" options={groups} onChange={(e) => setGroup(e.target.value)} />
            </>
          )}
        </div>
        {list.error ? (
          <FormAlert>{getErrorMessage(list.error)}</FormAlert>
        ) : (
          <div className="max-h-96 overflow-auto rounded-lg border border-gray-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-gray-50 text-xs text-gray-600">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      aria-label="Select every account on this page"
                      checked={pageSelected}
                      disabled={!accounts.length}
                      onChange={(e) => toggle(accounts.map((a) => a.id), e.target.checked)}
                    />
                  </th>
                  <th className="px-3 py-2">UACS code</th>
                  <th className="px-3 py-2">Account title</th>
                  <th className="px-3 py-2">COA status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2">
                      <input type="checkbox" className="size-4 accent-brand-600" aria-label={`Select ${a.uacs_code} ${a.name}`} checked={selected.has(a.id)} onChange={(e) => toggle([a.id], e.target.checked)} />
                    </td>
                    <td className="px-3 py-2 font-medium tabular-nums">{a.uacs_code}</td>
                    <td className="px-3 py-2">
                      {a.name}
                      <span className="block text-xs text-gray-500">{rcaPath(a)}</span>
                    </td>
                    <td className="px-3 py-2">{rcaStatusLabel(a.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!accounts.length && <p className="px-3 py-6 text-center text-sm text-gray-500">{list.isFetching ? "Loading the accounts…" : "No account without a UACS object matches."}</p>}
          </div>
        )}
        {!!list.data?.total && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPageChange={setPage} pageSizeOptions={[15, 50, 100]} onPageSizeChange={setPerPage} />}
      </div>
    </Modal>
  );
}
