/**
 * Revised Chart of Accounts as the eBudget backend serves it
 * (backend-api routes/ebudget-revised-coa.php): read-only accounts copied from
 * eNGAS, and each appropriation line's link to one of them. Shapes mirror
 * RevisedCoaAccountResource and AppropriationAccountResource.
 * See docs/APPROPRIATIONS_API_INTEGRATION.md and docs/REVISED_COA_INTEGRATION.md.
 */
import type { BackendPageQuery, IsoDateTime, PesoString, Ulid } from "@/types/backend";

/** 1 Classification, 2 Sub-Class, 3 Group, 4 Object Code; null = entered by hand in eNGAS. */
export type RcaLevel = 1 | 2 | 3 | 4;

/** COA's own status. `null` = the source list gave none: shown as "—", never guessed. */
export type RcaStatus = "active" | "inactive" | null;

export type AccountMatchStatus = "matched" | "not_found" | "heading" | "no_uacs_code" | "inactive" | "no_uacs_object" | "title_mismatch";

export type AccountLinkState = "current" | "changed" | "inactive" | "missing" | "uacs_object_changed" | "unlinked";

export interface RcaAccountSummary {
  /** eNGAS account id: the identifier stored on a link. */
  id: number;
  code: string;
  uacs_code: string | null;
  name: string;
  level: RcaLevel | null;
  level_label: string | null;
  is_heading: boolean;
  status: RcaStatus;
  is_active: boolean;
}

export interface AccountMatch {
  status: AccountMatchStatus;
  status_label: string;
  matched: boolean;
  /** Why it doesn't match, for people; null when matched. */
  message: string | null;
  uacs_code: string;
  rca_account: { id: number; code: string; uacs_code: string | null; name: string; level: RcaLevel | null } | null;
  uacs_object: { id: number; code: string; description: string; is_active: boolean } | null;
}

export interface RcaAccount extends RcaAccountSummary {
  description: string | null;
  account_type: { id: number; code: string | null; name: string | null };
  parent_id: number | null;
  sub_class: string | null;
  group_name: string | null;
  sort_order: number;
  /** Whether a line may be classified under it (object code, has UACS code, not inactive). */
  assignable: boolean;
  eligibility: { status: AccountMatchStatus; label: string } | null;
  /** With `with_match=1` and on a single read. */
  uacs_object_match?: AccountMatch | null;
  /** Single read only: headings top first, direct children. */
  ancestors?: RcaAccountSummary[];
  children?: RcaAccountSummary[];
  source_updated_at: string | null;
}

export interface RcaTreeNode extends RcaAccountSummary {
  parent_id: number | null;
  account_type_id: number;
  sort_order: number;
  assignable: boolean;
}

export interface RevisedCoaStatus {
  shared: boolean;
  accounts: number;
  last_synced_at: string | null;
  available: boolean;
}

export type RcaSortField = "code" | "uacs_code" | "name" | "level" | "sort_order";

export interface RcaAccountQuery extends BackendPageQuery {
  search?: string;
  uacs_code?: string;
  account_type_id?: number;
  level?: RcaLevel;
  parent_id?: number;
  roots?: 0 | 1;
  /** "none" = NULL status */
  status?: "active" | "inactive" | "none";
  assignable?: 0 | 1;
  /** 1: only accounts with an eBudget UACS object of the same code and title (what a line can be linked to). */
  matched?: 0 | 1;
  with_match?: 0 | 1;
  /** Prefix "-" for descending. */
  sort?: RcaSortField | `-${RcaSortField}`;
}

/** One UACS object's Revised COA account; `account` is null when no account has its code. */
export interface UacsObjectAccount {
  uacs_object_id: number;
  match: AccountMatch;
  account: RcaAccount | null;
}

/** GET master-data/uacs-objects/accounts: the asked objects, and a summary over every UACS object. */
export interface UacsObjectAccounts {
  data: UacsObjectAccount[];
  summary: {
    uacs_objects: number;
    matched: number;
    by_status: Partial<Record<AccountMatchStatus, number>>;
    /** Usable accounts eBudget has no UACS object for. */
    accounts_without_object: number;
  };
}

export interface AddFromAccountsResult {
  created: { id: number; code: string; description: string; is_active: boolean }[];
  skipped: { rca_account_id: number; account: string | null; reason: string }[];
  /** With `all`: accounts left for another request (0 when done). */
  remaining: number;
}

/** Which accounts without a UACS object to add: the filters of the candidates list. */
export type AddAllFilters = Pick<RcaAccountQuery, "search" | "account_type_id" | "parent_id">;

export interface AppropriationAccount {
  appropriation_id: number;
  appropriation_no: string;
  uacs_object: { id: number; code: string; description: string };
  state: AccountLinkState;
  state_label: string;
  /** false when the Revised COA couldn't be read: `state` then only says linked/unlinked. */
  verified: boolean;
  /** The link as saved: the account id and the code/title it was linked with. */
  link: { rca_account_id: number; uacs_code: string; account_title: string; linked_by: Ulid; linked_at: IsoDateTime } | null;
  /** The account as it is now in the Revised COA. */
  account: (RcaAccountSummary & { account_type: { id: number; code: string | null; name: string | null }; sub_class: string | null; group_name: string | null }) | null;
  ancestors?: RcaAccountSummary[];
  /** Unlinked lines: what their UACS object would match. */
  suggestion: AccountMatch | null;
}

export interface AppropriationAccountQuery extends BackendPageQuery {
  fiscal_year_id?: Ulid;
  appropriation_ids?: number[];
  linked?: 0 | 1;
}

export interface AutoLinkInput {
  fiscal_year_id?: Ulid;
  appropriation_import_id?: Ulid;
  appropriation_ids?: number[];
  /** false = dry run */
  apply?: boolean;
}

export interface AutoLinkResult {
  applied: boolean;
  checked: number;
  linked: number;
  unmatched: number;
  skipped_closed: number;
  by_status: Partial<Record<AccountMatchStatus, number>>;
  lines: (AccountMatch & { appropriation_id: number; appropriation_no: string; fiscal_year_open: boolean })[];
  truncated: boolean;
}

export interface SummaryGroup {
  id: number;
  code: string;
  description: string;
  lines: number;
  amount: PesoString;
}

export interface SummaryHeading {
  uacs_code: string;
  name: string | null;
  rca_account_id: number | null;
  lines: number;
  amount: PesoString;
}

export interface AppropriationSummary {
  fiscal_year_id: Ulid;
  organization_id: number | null;
  lines: number;
  amount: PesoString;
  linked: { lines: number; amount: PesoString };
  unlinked: { lines: number; amount: PesoString };
  by_allotment_class: SummaryGroup[];
  by_fund_source: SummaryGroup[];
  by_account_sub_class: SummaryHeading[];
  by_account_group: SummaryHeading[];
}

export interface GaaAccountCheckLine {
  row: number;
  uacs_object_code: string | null;
  uacs_object_description: string | null;
  /** null when there is no account or no description to compare. */
  description_matches: boolean | null;
  /** Usable accounts under other codes titled like the description. For a person to choose from: never linked by title. */
  title_matches: { id: number; code: string; uacs_code: string | null; name: string; level: RcaLevel | null }[];
  /** More than one account carries the title. */
  title_ambiguous: boolean;
  match: AccountMatch | null;
}

export interface GaaAccountCheck {
  data: GaaAccountCheckLine[];
  summary: { lines: number; matched: number; title_ambiguous: number; by_status: Record<string, number> };
}

/** Display text for COA's status: NULL is "—" (not given by the source). */
export function rcaStatusLabel(status: RcaStatus): string {
  return status === "active" ? "Active" : status === "inactive" ? "Inactive" : "—";
}

/** "Expenses › Maintenance and Other Operating Expenses › Traveling Expenses": the account's headings, top first. */
export function rcaPath(a: { account_type: { name: string | null }; sub_class: string | null; group_name: string | null }): string {
  return [a.account_type.name, a.sub_class, a.group_name].filter(Boolean).join(" › ");
}

/** "50201010 · Traveling Expenses - Local": code and title always together. */
export function rcaLabel(a: { uacs_code: string | null; code: string; name: string }): string {
  return `${a.uacs_code ?? a.code} · ${a.name}`;
}

export const LINK_STATE_TONE: Record<AccountLinkState, "green" | "amber" | "red" | "gray"> = {
  current: "green",
  changed: "amber",
  uacs_object_changed: "amber",
  inactive: "red",
  missing: "red",
  unlinked: "gray",
};

/**
 * Whether two account titles are the same: case, runs of spaces, spacing
 * around "-" and "/" and a trailing period don't matter. The backend's rule
 * (App\Support\EBudget\AccountTitle), for hints while typing; the backend decides.
 */
export function sameTitle(a: string, b: string): boolean {
  const key = (t: string) =>
    t
      .trim()
      .toLowerCase()
      .replace(/\s*([-/])\s*/g, "$1")
      .replace(/\s+/g, " ")
      .replace(/\.+$/, "");
  return key(a) === key(b);
}
