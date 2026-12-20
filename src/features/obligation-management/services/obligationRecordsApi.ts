import { api } from "@/store/services/api";
import { fromService } from "@/lib/api/client";
import { obligationRecordsService } from "@/services/backend";
import type { Paginated } from "@/types/api";
import type { ObligationAttachment, ObligationDocumentType, ObligationRecord, ObligationRecordInput, ObligationRecordQuery } from "../types/records";
import { summarizeObligations, type ObligationTotals } from "../records/summary";

const LIST = { type: "ObligationRecord" as const, id: "LIST" };
/** Obligations change the Allotment Classes summary and what an allotment can still cancel. */
const ALLOTMENTS = { type: "AllotmentRecord" as const, id: "LIST" };
const affected = (id: string) => [LIST, ALLOTMENTS, { type: "ObligationRecord" as const, id }];

/** Reads every page of the list (100 per page, the API maximum). */
async function readAll(q: Omit<ObligationRecordQuery, "page" | "per_page">) {
  const records: ObligationRecord[] = [];
  for (let page = 1; page <= 100; page++) {
    const res = await obligationRecordsService.list({ ...q, page, per_page: 100 });
    records.push(...res.items);
    if (!res.items.length || records.length >= res.total) break;
  }
  return records;
}

/** RTK Query cache for the backend's obligations (ORS) and their documents. */
export const obligationRecordsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getObligationRecords: build.query<Paginated<ObligationRecord>, ObligationRecordQuery>({
      queryFn: (q) => fromService(() => obligationRecordsService.list(q)),
      providesTags: (result) => [LIST, ...(result?.items.map((o) => ({ type: "ObligationRecord" as const, id: o.id })) ?? [])],
    }),
    /** Every obligation matching the filters, summed (tabs, charts, export, allotment balances). */
    getObligationRecordTotals: build.query<ObligationTotals, Omit<ObligationRecordQuery, "page" | "per_page">>({
      queryFn: (q) => fromService(async () => summarizeObligations(await readAll(q))),
      providesTags: [LIST],
    }),
    getObligationRecord: build.query<ObligationRecord, string>({
      queryFn: (id) => fromService(() => obligationRecordsService.get(id)),
      providesTags: (_r, _e, id) => [{ type: "ObligationRecord", id }],
    }),
    createObligationRecord: build.mutation<ObligationRecord, ObligationRecordInput>({
      queryFn: (input) => fromService(() => obligationRecordsService.create(input)),
      invalidatesTags: [LIST, ALLOTMENTS],
    }),
    updateObligationRecord: build.mutation<ObligationRecord, { id: string; input: Partial<ObligationRecordInput> }>({
      queryFn: ({ id, input }) => fromService(() => obligationRecordsService.update(id, input)),
      invalidatesTags: (_r, _e, { id }) => affected(id),
    }),
    deleteObligationRecord: build.mutation<null, string>({
      queryFn: (id) => fromService(() => obligationRecordsService.remove(id)),
      invalidatesTags: [LIST, ALLOTMENTS],
    }),
    submitObligationRecord: build.mutation<ObligationRecord, { id: string; remarks?: string }>({
      queryFn: ({ id, remarks }) => fromService(() => obligationRecordsService.submit(id, remarks)),
      invalidatesTags: (_r, _e, { id }) => affected(id),
    }),
    cancelObligationRecord: build.mutation<ObligationRecord, { id: string; reason: string }>({
      queryFn: ({ id, reason }) => fromService(() => obligationRecordsService.cancel(id, reason)),
      invalidatesTags: (_r, _e, { id }) => affected(id),
    }),
    /** Answers with the attachment only, so the obligation is fetched again. */
    uploadObligationAttachment: build.mutation<ObligationAttachment, { id: string; file: File; documentType?: ObligationDocumentType | null }>({
      queryFn: ({ id, file, documentType }) => fromService(() => obligationRecordsService.uploadAttachment(id, file, documentType)),
      invalidatesTags: (_r, _e, { id }) => [{ type: "ObligationRecord", id }],
    }),
    deleteObligationAttachment: build.mutation<null, { id: string; attachmentId: string }>({
      queryFn: ({ id, attachmentId }) => fromService(() => obligationRecordsService.deleteAttachment(id, attachmentId)),
      invalidatesTags: (_r, _e, { id }) => [{ type: "ObligationRecord", id }],
    }),
  }),
});

export const {
  useGetObligationRecordsQuery,
  useGetObligationRecordTotalsQuery,
  useGetObligationRecordQuery,
  useCreateObligationRecordMutation,
  useUpdateObligationRecordMutation,
  useDeleteObligationRecordMutation,
  useSubmitObligationRecordMutation,
  useCancelObligationRecordMutation,
  useUploadObligationAttachmentMutation,
  useDeleteObligationAttachmentMutation,
} = obligationRecordsApi;
