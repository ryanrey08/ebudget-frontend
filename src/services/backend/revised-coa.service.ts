import { BACKEND } from "@/lib/api/endpoints";
import type { Paginated } from "@/types/api";
import type {
  AddAllFilters,
  AddFromAccountsResult,
  AppropriationAccount,
  AppropriationAccountQuery,
  AppropriationSummary,
  AutoLinkInput,
  AutoLinkResult,
  GaaAccountCheck,
  RcaAccount,
  RcaAccountQuery,
  RcaTreeNode,
  RevisedCoaStatus,
  UacsObjectAccounts,
} from "@/features/appropriations/types/revisedCoa";
import { backend, compact } from "./http";

/**
 * The Revised COA (read-only, eNGAS's accounts as eBudget's backend serves
 * them) and appropriation lines' links to it. The backend answers 409
 * `revised_coa_not_shared` / `revised_coa_not_synced` until eNGAS shares the
 * dataset and a sync has run; `status()` never fails.
 */
export const revisedCoaService = {
  status: () => backend.get<RevisedCoaStatus>(BACKEND.revisedCoaStatus),
  accounts: (query: RcaAccountQuery) => backend.get<Paginated<RcaAccount>>(BACKEND.revisedCoaAccounts, compact(query)),
  tree: (accountTypeId?: number) => backend.get<RcaTreeNode[]>(BACKEND.revisedCoaTree, compact({ account_type_id: accountTypeId })),
  account: (id: number) => backend.get<RcaAccount>(BACKEND.revisedCoaAccount(id)),
};

export const appropriationAccountsService = {
  /** Laravel reads repeated `key[]` as an array. */
  list: ({ appropriation_ids, ...query }: AppropriationAccountQuery) =>
    backend.get<Paginated<AppropriationAccount>>(BACKEND.appropriationAccounts, { ...compact(query), ...(appropriation_ids?.length ? { "appropriation_ids[]": appropriation_ids } : {}) }),
  get: (appropriationId: number) => backend.get<AppropriationAccount>(BACKEND.appropriationAccount(appropriationId)),
  /** 422 on `rca_account_id` when the account doesn't fit the line (code, title, heading, inactive). */
  link: (appropriationId: number, rcaAccountId: number) => backend.put<AppropriationAccount>(BACKEND.appropriationAccount(appropriationId), { rca_account_id: rcaAccountId }),
  unlink: (appropriationId: number) => backend.delete(BACKEND.appropriationAccount(appropriationId)),
  /** `apply: false` (default) is a dry run. */
  autoLink: (input: AutoLinkInput) => backend.post<AutoLinkResult>(BACKEND.appropriationAccountsAutoLink, input),
  summary: (fiscalYearId: string, organizationId?: number) => backend.get<AppropriationSummary>(BACKEND.appropriationSummary, compact({ fiscal_year_id: fiscalYearId, organization_id: organizationId })),
  /**
   * GAA upload lines' UACS codes against the Revised COA (nothing saved).
   * The body has both `data` and `summary`, so the raw body is kept.
   */
  gaaCheck: (lines: { row: number; uacs_object_code: string | null; uacs_object_description: string | null }[]): Promise<GaaAccountCheck> => {
    return backend.post<GaaAccountCheck>(BACKEND.gaaAccountCheck, { lines }, { rawResponse: true, timeoutMs: 60_000 });
  },
};

/** Master data's UACS objects against the Revised COA, and adding them from it (permissions of UACS objects). */
export const uacsObjectAccountsService = {
  /** At most 100 ids; none returns only the summary. The body has `data` and `summary`, so the raw body is kept. */
  list: (ids: number[]): Promise<UacsObjectAccounts> =>
    backend.get<UacsObjectAccounts>(BACKEND.uacsObjectAccounts, ids.length ? { "uacs_object_ids[]": ids } : {}, { rawResponse: true }),
  candidates: (query: RcaAccountQuery) => backend.get<Paginated<RcaAccount>>(BACKEND.uacsObjectAccountCandidates, compact(query)),
  /** At most 200 accounts. Those that can't be used or already exist come back in `skipped`. */
  addFromAccounts: (rcaAccountIds: number[]) => backend.post<AddFromAccountsResult>(BACKEND.uacsObjectsFromAccounts, { rca_account_ids: rcaAccountIds }),
  /** The next 200 accounts without a UACS object. Repeat while `remaining` isn't 0. */
  addNext: (filters: AddAllFilters) => backend.post<AddFromAccountsResult>(BACKEND.uacsObjectsFromAccounts, { all: true, ...compact(filters) }),
};
