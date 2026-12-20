"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/Input";
import { Select, type SelectOption } from "@/components/ui/Select";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorMessage } from "@/lib/api/error-handler";
import { useGetRevisedCoaAccountQuery, useGetRevisedCoaAccountsQuery, useGetRevisedCoaStatusQuery, useGetRevisedCoaTreeQuery } from "../../services/revisedCoaApi";
import { rcaLabel, rcaPath, rcaStatusLabel, type RcaAccountQuery } from "../../types/revisedCoa";
import { classificationOptions, groupOptions } from "./headings";

/** What the form keeps for the chosen account: its id, label and the eBudget UACS object it matches. */
export interface PickedAccount {
  rcaAccountId: number;
  label: string;
  /**
   * eBudget UACS object of the same code and title: the line's
   * `uacs_object_id` follows it. Absent for the link the line was loaded with.
   */
  uacsObjectId?: number;
  /** "code – description" of that UACS object, for the UACS select. */
  uacsObjectLabel?: string;
}

/**
 * Picks a Revised COA account for an appropriation line. Searches code, UACS
 * code and title on the server, shows code and title together with the
 * classification › sub-class › group above it. Only accounts a line can take
 * are listed (object codes, active, not "inactive" in COA's list). Those whose
 * UACS code has no eBudget UACS object of the same title are listed with the
 * reason but can't be chosen: the backend refuses that link. The list narrows
 * by classification and by group, taken from the Revised COA's own headings.
 *
 * `value` stays listed when it isn't in the results (the saved link of an
 * account since renamed or deactivated). `uacsCode` narrows the list to one code (used when the line's UACS object
 * can't change, e.g. it has an allotment). Optional: a line without an account
 * still saves.
 */
export function RevisedCoaAccountPicker({
  id,
  value,
  onChange,
  uacsCode,
  disabled,
  invalid,
}: {
  id: string;
  value: PickedAccount | null;
  onChange: (account: PickedAccount | null) => void;
  uacsCode?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const status = useGetRevisedCoaStatusQuery();
  const available = !!status.data?.available;
  const [draft, setDraft] = useState("");
  const search = useDebouncedValue(draft.trim(), 300);
  const [classification, setClassification] = useState("");
  const [group, setGroup] = useState("");
  const browsing = !disabled && !uacsCode;
  const tree = useGetRevisedCoaTreeQuery(undefined, { skip: !available || !browsing });
  const classifications = useMemo(() => classificationOptions(tree.data ?? []), [tree.data]);
  const groups = useMemo(() => groupOptions(tree.data ?? [], classification ? Number(classification) : undefined), [tree.data, classification]);
  const narrowed = !!(uacsCode || search || classification || group);
  const query: RcaAccountQuery = {
    search: search || undefined,
    uacs_code: uacsCode,
    account_type_id: browsing && classification ? Number(classification) : undefined,
    parent_id: browsing && group ? Number(group) : undefined,
    assignable: 1,
    with_match: 1,
    per_page: 50,
    sort: "uacs_code",
  };
  // What can be chosen. Asked for on its own, so other accounts never push it off the page.
  const list = useGetRevisedCoaAccountsQuery({ ...query, matched: 1 }, { skip: !available || disabled });
  // Everything found, to say why the rest can't be chosen; only once the user looks for something.
  const found = useGetRevisedCoaAccountsQuery(query, { skip: !available || disabled || !narrowed });
  const usable = useMemo(() => list.data?.items ?? [], [list.data]);
  const refused = useMemo(() => (narrowed ? (found.data?.items ?? []).filter((a) => !a.uacs_object_match?.matched) : []), [narrowed, found.data]);
  const unusable = narrowed && found.data && list.data ? Math.max(found.data.total - list.data.total, 0) : 0;
  const fetching = list.isFetching || found.isFetching;

  const options = useMemo(() => {
    const opts: SelectOption[] = usable.map((a) => ({ value: String(a.id), label: `${rcaLabel(a)}  (${rcaPath(a)})` }));
    // Found, but the backend would refuse the link: shown with the reason.
    for (const a of refused) {
      opts.push({ value: String(a.id), label: `${rcaLabel(a)}  (${a.uacs_object_match?.status_label ?? "Not checked"})`, disabled: true });
    }
    if (value && !opts.some((o) => o.value === String(value.rcaAccountId))) opts.unshift({ value: String(value.rcaAccountId), label: value.label });
    return opts;
  }, [refused, usable, value]);

  if (status.isLoading) return <p className="text-xs text-gray-500">Checking the Revised Chart of Accounts…</p>;
  if (!available) {
    return (
      <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
        {status.error
          ? "The Revised Chart of Accounts couldn't be reached. The line can still be saved; link its account later."
          : !status.data?.shared
            ? "The Revised Chart of Accounts isn't shared with eBudget yet (eNGAS shares it). The line can still be saved without an account."
            : "The Revised Chart of Accounts hasn't been copied to eBudget yet. The line can still be saved without an account."}
        {value && <span className="mt-1 block font-medium text-gray-700">Linked: {value.label}</span>}
      </p>
    );
  }

  const pick = (raw: string) => {
    if (!raw) return onChange(null);
    if (value && raw === String(value.rcaAccountId)) return;
    const a = usable.find((x) => String(x.id) === raw);
    const object = a?.uacs_object_match?.uacs_object;
    if (a && object) onChange({ rcaAccountId: a.id, label: rcaLabel(a), uacsObjectId: object.id, uacsObjectLabel: `${object.code} – ${object.description}` });
  };

  return (
    <div className="space-y-1.5">
      {browsing && (
        <div className="grid gap-1.5 sm:grid-cols-3">
          <Input
            type="search"
            aria-label="Search the Revised Chart of Accounts"
            placeholder="Search UACS code or account title…"
            value={draft}
            maxLength={100}
            onChange={(e) => setDraft(e.target.value)}
            className="h-8 text-xs"
          />
          <Select
            aria-label="Account classification"
            className="h-8 text-xs"
            value={classification}
            placeholder="All classifications"
            options={classifications}
            onChange={(e) => {
              setClassification(e.target.value);
              setGroup("");
            }}
          />
          <Select aria-label="Account group" className="h-8 text-xs" value={group} placeholder="All account groups" options={groups} onChange={(e) => setGroup(e.target.value)} />
        </div>
      )}
      {list.error && <p className="text-xs text-red-600">The accounts couldn&apos;t be loaded: {getErrorMessage(list.error)}</p>}
      <Select
        id={id}
        value={value ? String(value.rcaAccountId) : ""}
        disabled={disabled}
        invalid={invalid}
        placeholder={fetching && !options.length ? "Loading…" : "No account (optional)"}
        options={options}
        onChange={(e) => pick(e.target.value)}
      />
      {value && <PickedAccountDetails id={value.rcaAccountId} />}
      {!fetching && !list.error && !usable.length && (
        <p className="text-xs text-amber-700">
          {unusable
            ? `${unusable} account${unusable === 1 ? "" : "s"} found, but none has an eBudget UACS object with the same code and title. Update the UACS object under Master Data first.`
            : uacsCode
              ? `No usable Revised COA account has UACS code ${uacsCode}.`
              : "No usable account matches the search."}
        </p>
      )}
      {usable.length > 0 && unusable > 0 && (
        <p className="text-xs text-gray-500">
          {unusable} more account{unusable === 1 ? "" : "s"} found without a matching eBudget UACS object (same code and title), so they can&apos;t be chosen.{" "}
          <Link href="/master-data/uacs-objects" target="_blank" rel="noopener noreferrer" className="font-medium underline">
            Add UACS objects
          </Link>
        </p>
      )}
      {((list.data?.total ?? 0) > 50 || (narrowed && (found.data?.total ?? 0) > 50)) && <p className="text-xs text-gray-500">Only the first 50 accounts are listed. Search to narrow the list.</p>}
    </div>
  );
}

/** The chosen account's headings, level and COA status, as the Revised COA has them now. */
function PickedAccountDetails({ id }: { id: number }) {
  const account = useGetRevisedCoaAccountQuery(id);
  const a = account.currentData;
  if (!a) return account.error ? <p className="text-xs text-amber-700">This account couldn&apos;t be read from the Revised Chart of Accounts.</p> : null;
  return (
    <p className="text-xs text-gray-600">
      <span className="block">{a.ancestors?.length ? a.ancestors.map((h) => h.name).join(" › ") : rcaPath(a)}</span>
      <span className="block text-gray-500">
        {a.level_label ?? "Unleveled"} · COA status {rcaStatusLabel(a.status)}
        {a.description && ` · ${a.description}`}
      </span>
      {!a.assignable && <span className="block text-amber-700">{a.eligibility?.label ?? "Can't be used"}: this line keeps its saved account, but another line can&apos;t take it.</span>}
    </p>
  );
}
