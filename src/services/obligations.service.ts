import { apiClient } from "@/lib/api/api-client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import type { MessageResponse, Paginated } from "@/types/api";
import type {
  Obligation,
  ObligationDetail,
  ObligationDocument,
  ObligationInput,
  ObligationListParams,
  ObligationLookups,
  ObligationSummary,
  ObligationWorkflowRequest,
} from "@/features/obligation-management/types";

/**
 * Demo obligations (dashboard, BFARS and other demo modules). Marked `demo`
 * so real mode never sends them to the backend, whose /obligations has a
 * different contract (see src/services/backend/obligations.service.ts).
 */
const DEMO = { demo: true } as const;

export const obligationsService = {
  getAll: (params: ObligationListParams) => apiClient.get<Paginated<Obligation>>(ENDPOINTS.obligations.list, params, DEMO),
  getSummary: (params: { fiscalYear: number }) => apiClient.get<ObligationSummary>(ENDPOINTS.obligations.summary, params, DEMO),
  getLookups: () => apiClient.get<ObligationLookups>(ENDPOINTS.obligations.lookups, undefined, DEMO),
  getNextNumber: (params: { fiscalYear: number }) => apiClient.get<{ referenceNo: string }>(ENDPOINTS.obligations.nextNumber, params, DEMO),
  /** Detail including approval history (`history`) and documents. */
  getById: (id: string) => apiClient.get<ObligationDetail>(ENDPOINTS.obligations.detail(id), undefined, DEMO),
  create: (payload: ObligationInput) => apiClient.post<Obligation>(ENDPOINTS.obligations.list, payload, DEMO),
  /** Drafts and returned requests only. */
  update: ({ id, ...payload }: ObligationInput & { id: string }) => apiClient.put<Obligation>(ENDPOINTS.obligations.detail(id), payload, DEMO),
  /** submit / approve / return / reject / certify / saveRemarks */
  workflow: ({ id, ...payload }: ObligationWorkflowRequest) => apiClient.post<ObligationDetail>(ENDPOINTS.obligations.workflow(id), payload, DEMO),
  delete: (id: string) => apiClient.delete<MessageResponse>(ENDPOINTS.obligations.detail(id), DEMO),
  uploadDocument: (file: File) => apiClient.upload<ObligationDocument>(ENDPOINTS.obligations.documents, { file }, DEMO),
};
