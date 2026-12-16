"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorMessage } from "@/lib/api/error-handler";
import { useGetUacsObjectAccountCandidatesQuery, useGetUacsObjectAccountsQuery } from "@/features/appropriations/services/revisedCoaApi";
import { rcaLabel, rcaPath, rcaStatusLabel, sameTitle } from "@/features/appropriations/types/revisedCoa";
import type { UacsObject } from "../types";

/**
 * In the UACS object form: choose a Revised COA account to fill the code and
 * title (new objects), and say how the code and title typed compare with the
 * account of that code. A hint only: an object outside the Revised COA can
 * still be saved, as before, but its lines can't be linked to an account.
 */
export function UacsObjectAccountHint({
  mode,
  row,
  code,
  description,
  onFill,
}: {
  mode: "create" | "edit";
  row?: UacsObject;
  code: string;
  description: string;
  onFill: (name: string, value: string) => void;
}) {
  const typed = useDebouncedValue(code.trim(), 300);
  const own = !!row && typed === row.code;
  // The saved object's own account; any other code is looked up among the accounts without an object.
  const saved = useGetUacsObjectAccountsQuery(row ? [row.id] : [], { skip: !own });
  const wellFormed = /^\d{8}$/.test(typed);
  const lookup = useGetUacsObjectAccountCandidatesQuery({ uacs_code: typed, per_page: 1 }, { skip: own || !wellFormed });
  const loading = own ? saved.isFetching : wellFormed && lookup.isFetching;
  const savedMatch = own ? saved.currentData?.data[0] : undefined;
  const account = own ? savedMatch?.account : lookup.currentData?.items[0];
  const error = own ? saved.error : lookup.error;

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
      {mode === "create" && (
        <AccountSearch
          onPick={(a) => {
            onFill("code", a.code);
            onFill("description", a.title);
          }}
        />
      )}
      {error ? (
        <p className="text-xs text-red-600">The Revised COA couldn&apos;t be checked: {getErrorMessage(error)}</p>
      ) : !typed ? (
        mode === "edit" && <p className="text-xs text-gray-600">Enter an object code to check it against the Revised COA.</p>
      ) : loading || typed !== code.trim() ? (
        <p className="text-xs text-gray-500">Checking the Revised COA…</p>
      ) : account ? (
        <div className="text-xs text-gray-600">
          <p className="font-medium text-gray-900">Revised COA: {rcaLabel(account)}</p>
          <p>
            {rcaPath(account)} · COA status {rcaStatusLabel(account.status)}
          </p>
          {!account.assignable && <p className="mt-1 text-amber-700">{account.eligibility?.label ?? "Can't be used"}: appropriation lines can&apos;t be linked to this account.</p>}
          {sameTitle(description, account.name) ? (
            <p className="mt-1 text-green-700">The description matches the account title.</p>
          ) : (
            <p className="mt-1 text-amber-700">
              The description isn&apos;t the account title, so lines with this object can&apos;t be linked to the account.{" "}
              <Button type="button" variant="outline" size="sm" onClick={() => onFill("description", account.name)}>
                Use the account title
              </Button>
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-amber-700">No usable Revised COA account {own ? "has" : "without a UACS object has"} code {typed}. It can be saved, but lines with it can&apos;t be linked to an account.</p>
      )}
    </div>
  );
}

function AccountSearch({ onPick }: { onPick: (account: { code: string; title: string }) => void }) {
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState("");
  const search = useDebouncedValue(draft.trim(), 300);
  const list = useGetUacsObjectAccountCandidatesQuery({ search: search || undefined, per_page: 50, sort: "uacs_code" });
  const accounts = list.data?.items ?? [];
  return (
    <div>
      <label htmlFor="uacs-from-account" className="mb-1.5 block text-sm font-medium text-gray-700">
        Fill from a Revised COA account
      </label>
      <div className="space-y-1.5">
        <Input type="search" aria-label="Search the Revised Chart of Accounts" placeholder="Search UACS code or account title…" value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} className="h-8 text-xs" />
        <Select
          id="uacs-from-account"
          value={accounts.some((a) => String(a.id) === picked) ? picked : ""}
          placeholder={list.isFetching && !accounts.length ? "Loading…" : "Choose an account (optional)"}
          options={accounts.map((a) => ({ value: String(a.id), label: `${rcaLabel(a)}  (${rcaPath(a)})` }))}
          onChange={(e) => {
            setPicked(e.target.value);
            const a = accounts.find((x) => String(x.id) === e.target.value);
            if (a?.uacs_code) onPick({ code: a.uacs_code, title: a.name });
          }}
        />
        {list.error && <p className="text-xs text-red-600">The accounts couldn&apos;t be loaded: {getErrorMessage(list.error)}</p>}
        {!list.isFetching && !list.error && !accounts.length && <p className="text-xs text-gray-500">No usable account without a UACS object matches.</p>}
        {(list.data?.total ?? 0) > 50 && <p className="text-xs text-gray-500">Only the first 50 accounts are listed. Search to narrow the list.</p>}
      </div>
    </div>
  );
}
