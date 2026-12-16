import { api } from "@/store/services/api";
import { fromService } from "@/lib/api/client";
import { appropriationAccountsService, revisedCoaService, uacsObjectAccountsService } from "@/services/backend";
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
} from "../types/revisedCoa";

const ACCOUNTS = { type: "RevisedCoaAccount" as const, id: "LIST" };
const LINKS = { type: "AppropriationAccount" as const, id: "LIST" };

/**
 * RTK Query cache for the Revised COA (read-only, from eNGAS through eBudget's
 * backend) and the appropriation lines' account links.
 */
export const revisedCoaApi = api.injectEndpoints({
  endpoints: (build) => ({
    getRevisedCoaStatus: build.query<RevisedCoaStatus, void>({
      queryFn: () => fromService(() => revisedCoaService.status()),
      providesTags: [ACCOUNTS],
    }),
    getRevisedCoaAccounts: build.query<Paginated<RcaAccount>, RcaAccountQuery>({
      queryFn: (q) => fromService(() => revisedCoaService.accounts(q)),
      providesTags: [ACCOUNTS],
    }),
    getRevisedCoaTree: build.query<RcaTreeNode[], number | undefined>({
      queryFn: (accountTypeId) => fromService(() => revisedCoaService.tree(accountTypeId)),
      providesTags: [ACCOUNTS],
    }),
    getRevisedCoaAccount: build.query<RcaAccount, number>({
      queryFn: (id) => fromService(() => revisedCoaService.account(id)),
      providesTags: (_r, _e, id) => [ACCOUNTS, { type: "RevisedCoaAccount", id: String(id) }],
    }),
    getAppropriationAccounts: build.query<Paginated<AppropriationAccount>, AppropriationAccountQuery>({
      queryFn: (q) => fromService(() => appropriationAccountsService.list(q)),
      providesTags: (result) => [LINKS, ...(result?.items.map((a) => ({ type: "AppropriationAccount" as const, id: String(a.appropriation_id) })) ?? [])],
    }),
    getAppropriationAccount: build.query<AppropriationAccount, number>({
      queryFn: (id) => fromService(() => appropriationAccountsService.get(id)),
      providesTags: (_r, _e, id) => [{ type: "AppropriationAccount", id: String(id) }],
    }),
    linkAppropriationAccount: build.mutation<AppropriationAccount, { appropriationId: number; rcaAccountId: number }>({
      queryFn: ({ appropriationId, rcaAccountId }) => fromService(() => appropriationAccountsService.link(appropriationId, rcaAccountId)),
      invalidatesTags: (_r, _e, { appropriationId }) => [LINKS, { type: "AppropriationAccount", id: String(appropriationId) }],
    }),
    unlinkAppropriationAccount: build.mutation<null, number>({
      queryFn: (appropriationId) => fromService(() => appropriationAccountsService.unlink(appropriationId)),
      invalidatesTags: (_r, _e, id) => [LINKS, { type: "AppropriationAccount", id: String(id) }],
    }),
    autoLinkAppropriationAccounts: build.mutation<AutoLinkResult, AutoLinkInput>({
      queryFn: (input) => fromService(() => appropriationAccountsService.autoLink(input)),
      invalidatesTags: (result) => (result?.applied ? [LINKS] : []),
    }),
    getAppropriationAccountSummary: build.query<AppropriationSummary, { fiscalYearId: string; organizationId?: number }>({
      queryFn: ({ fiscalYearId, organizationId }) => fromService(() => appropriationAccountsService.summary(fiscalYearId, organizationId)),
      providesTags: [LINKS, { type: "AppropriationLine", id: "LIST" }],
    }),
    checkGaaAccounts: build.mutation<GaaAccountCheck, { row: number; uacs_object_code: string | null; uacs_object_description: string | null }[]>({
      queryFn: (lines) => fromService(() => appropriationAccountsService.gaaCheck(lines)),
    }),
    /** A dry run over one import's lines: what is still unlinked, and why. Never cached: the linking job may still be running. */
    getImportUnlinked: build.query<AutoLinkResult, string>({
      queryFn: (importId) => fromService(() => appropriationAccountsService.autoLink({ appropriation_import_id: importId, apply: false })),
      keepUnusedDataFor: 0,
      providesTags: [LINKS],
    }),
    /** Master data: UACS objects (by id, at most 100) compared with the Revised COA. No ids: the summary only. */
    getUacsObjectAccounts: build.query<UacsObjectAccounts, number[]>({
      queryFn: (ids) => fromService(() => uacsObjectAccountsService.list(ids)),
      providesTags: [ACCOUNTS, { type: "UacsObject", id: "LIST" }],
    }),
    /** Usable accounts without a UACS object. */
    getUacsObjectAccountCandidates: build.query<Paginated<RcaAccount>, RcaAccountQuery>({
      queryFn: (q) => fromService(() => uacsObjectAccountsService.candidates(q)),
      providesTags: [ACCOUNTS, { type: "UacsObject", id: "LIST" }],
    }),
    addUacsObjectsFromAccounts: build.mutation<AddFromAccountsResult, number[]>({
      queryFn: (ids) => fromService(() => uacsObjectAccountsService.addFromAccounts(ids)),
      invalidatesTags: (result) => (result?.created.length ? [{ type: "UacsObject", id: "LIST" }, ACCOUNTS, LINKS] : []),
    }),
    /**
     * One batch of "add all" (200 at most). The lists refresh when the last
     * batch is in; a caller that stops earlier calls `refreshUacsObjects`.
     */
    addNextUacsObjects: build.mutation<AddFromAccountsResult, AddAllFilters>({
      queryFn: (filters) => fromService(() => uacsObjectAccountsService.addNext(filters)),
      invalidatesTags: (result) => (result && (!result.remaining || !result.created.length) ? [{ type: "UacsObject", id: "LIST" }, ACCOUNTS, LINKS] : []),
    }),
  }),
});

export const {
  useGetRevisedCoaStatusQuery,
  useGetRevisedCoaAccountsQuery,
  useGetRevisedCoaTreeQuery,
  useGetRevisedCoaAccountQuery,
  useGetAppropriationAccountsQuery,
  useGetAppropriationAccountQuery,
  useLinkAppropriationAccountMutation,
  useUnlinkAppropriationAccountMutation,
  useAutoLinkAppropriationAccountsMutation,
  useGetAppropriationAccountSummaryQuery,
  useCheckGaaAccountsMutation,
  useGetImportUnlinkedQuery,
  useGetUacsObjectAccountsQuery,
  useGetUacsObjectAccountCandidatesQuery,
  useAddUacsObjectsFromAccountsMutation,
  useAddNextUacsObjectsMutation,
} = revisedCoaApi;

/** After an "add all" that stopped partway: show what was added so far. */
export const refreshUacsObjects = () => revisedCoaApi.util.invalidateTags([{ type: "UacsObject", id: "LIST" }, ACCOUNTS, LINKS]);
