# Allotment, Obligation and Allotment Classes API integration

Source: "eBudget Allotment, Obligation and Allotment Classes API frontend integration guide" (PDF),
checked against `backend-api` main (3ed9d20) read-only: `routes/ebudget.php`, the obligation and
allotment controllers, form requests (`ObligationRequest`, `ListObligationsRequest`,
`ListAllotmentsRequest`), `ObligationRules`, resources and `AllotmentSummaryController`.
No file in `backend-api` was changed.

All calls go through the data proxy (`/api/v1/*` → `{backend}/api/v1/ebudget/*`) with the
session's bearer token, as the other backend modules do. Unauthenticated calls answer 401
(checked against the running backend through the proxy).

## Integrated endpoints by frontend module

| Module (route) | Endpoint | Frontend |
|---|---|---|
| Obligation Management list (`/obligation-management`) | `GET /obligations` (fiscal_year_id, allotment_id, organization_id, status, search, page, per_page; `meta.total_amount`) | `obligationRecordsService.list`, `useGetObligationRecordsQuery` |
| ″ tabs counts, monthly chart, CSV export | `GET /obligations` (every page, 100 per page) | `useGetObligationRecordTotalsQuery` |
| ″ KPI cards, "by allotment class" chart | `GET /allotments/summary?fiscal_year_id` | `useGetAllotmentClassSummaryQuery` |
| ″ row Delete (draft never submitted) | `DELETE /obligations/{id}` | `useDeleteObligationRecordMutation` |
| New / Edit Obligation (`/new`, `/{id}/edit`) | `POST /obligations`, `PATCH /obligations/{id}`, then `POST /obligations/{id}/submit` for "Submit for Approval" | `useCreate…`, `useUpdate…`, `useSubmitObligationRecordMutation` |
| ″ allotment and tranche pickers | `GET /allotments?fiscal_year_id` (active / fully_released; released tranches) | `useGetAllotmentRecordTotalsQuery` |
| ″ responsibility center, UACS object per item | `GET /master-data/organizations`, `GET /master-data/uacs-objects` (active) | `LookupSelect` |
| ″ balance aside | `GET /obligations?allotment_id` (pending + obligated) | `useObligationBalance` |
| ″ workflow preview | `GET /system-administration/approval-workflows?module=obligation_request&is_active=1` | `WorkflowStepper module="obligation_request"` |
| Obligation detail (`/{id}`) | `GET /obligations/{id}` | `useGetObligationRecordQuery` |
| ″ Submit / Resubmit (optional remarks) | `POST /obligations/{id}/submit` | `useSubmitObligationRecordMutation` |
| ″ Cancel (reason) | `POST /obligations/{id}/cancel` | `useCancelObligationRecordMutation` |
| ″ Attachments: upload (with document_type), download, remove | `POST /obligations/{id}/attachments`, `GET` / `DELETE /obligations/{id}/attachments/{attachmentId}` | `useUploadObligationAttachmentMutation`, `obligationRecordsService.downloadAttachment`, `useDeleteObligationAttachmentMutation` |
| ″ approval steps, approve / reject for the current approver | `GET /approval-requests/{id}`, step approve/reject | `ApprovalRequestPanel` (existing) |
| Approval request page (`/approvals/{id}`) | `module = obligation_request` → link "Open the obligation" (record_id) | `ApprovalRequestView` |
| Allotments (`/appropriations/allotments`) | `GET /allotments?allotment_class_id` (class filter now server-side) | `RecordsTable` |
| Allotment detail | `409 allotment_obligated` on cancelling a tranche or the allotment (shown in the dialog) | existing `PromptDialog` |
| Allotment Classes RAOPS / RAOMO / RAOCO / RAOFE (`/allotment-classes/{raop,raomo,raoco,raofe}`) | `GET /allotments/summary` (class figures), `GET /allotments?allotment_class_id`, `GET /obligations?fiscal_year_id` | `BackendRegistryView` (real mode); the demo registry stays for mock mode |

Permissions: `obligations.view` gates the Obligation Management menu item, `obligations.manage`
the create/edit/submit/cancel/delete/upload actions; `allotments.view` gates the Allotment Classes
menu. The server enforces them either way (403 is shown as an error state).

Status rules (from the guide, `obligationCan`): draft → edit, submit, cancel, delete (only if never
submitted); pending → nothing; rejected → edit, resubmit, cancel; obligated / cancelled → nothing;
upload except when cancelled; remove an attachment only while draft or rejected; nothing changes
once the fiscal year is not open.

Errors: 422 field errors are shown under the field (`items.N.field` in the item row, `items` above
the table); 409 problem details (`obligation_not_editable`, `no_active_approval_workflow`,
`allotment_obligated`, `fiscal_year_not_open`, …) are shown as the alert's text; 401 goes through
the existing session handling; empty lists show the table's empty state.

## Missing endpoints, documentation mismatches and backend limitations

1. **Allotment attachment upload answers with the attachment, not the allotment.** The guide says
   "release and attachment endpoints answer with the whole allotment";
   `AllotmentAttachmentController::store` (and the obligation one) return the attachment resource
   (201). The frontend refetches the record after an upload.
2. **No approval queue / list endpoint.** `/approval-requests` has only show, step approve/reject and
   the signature. An approver can reach an obligation's request from the obligation page or a link;
   there is no "my pending approvals" list.
3. **No per-allotment obligated amount** on the allotment resource. Balances in the obligation form
   and the class pages are computed from `GET /obligations?allotment_id` (pending + obligated). The
   server re-checks on submit (422 on `items`).
4. **Obligation list rows have `allotment.allotment_class` and `fund_source` = null** (documented).
   The list therefore has no class or fund-source filter (the backend list has none either); the
   class chart uses `/allotments/summary`.
5. **Allotment list `status` takes one value.** "active or fully_released" for the obligation form is
   one read of the year's allotments filtered in the browser.
6. **No disbursement data.** Disbursement columns, cards and chart series are shown as "—" / zero
   with a note, as the guide asks.
7. **No obligation import from PR/PO or APP, and no payee lookup.** The demo's "Import from PR/PO",
   "Import from APP" and payee picklist were removed from the form; payee name, TIN and address are
   typed. Attachments can only be uploaded once the obligation exists (on its page).
8. **No monthly breakdown endpoint.** "Obligations by Month" sums the year's obligations in the
   browser by obligation date.
9. **RAO registry create/detail screens** (`/allotment-classes/*/new`, `/{id}`) have no backend; in
   real mode the class pages link to Appropriations › Allotments instead.

## Files changed

- New: `src/features/obligation-management/types/records.ts`, `records/summary.ts`,
  `records/balance.ts`, `services/obligationRecordsApi.ts`, `src/services/backend/obligations.service.ts`,
  `src/features/allotment-classes/components/registry/BackendRegistryView.tsx`, `tests/obligations.test.ts`.
- Rewritten on the backend contract (same layout): `ObligationManagementView`, `ObligationForm`,
  `EditObligationView`, `ObligationCharts`, `ObligationStatusBadge`, `detail/ObligationDetailView`,
  `detail/ObligationCards`, `detail/ObligationStepper`.
- Updated: `lib/api/endpoints.ts` (paths), `services/backend/allotments.service.ts` (`summary`),
  `allotments/types/records.ts` (`allotment_class_id`, summary types), `allotmentRecordsApi.ts`
  (`getAllotmentClassSummary`), `AllotmentRecordsView` (server-side class filter),
  `AllotmentRecordDetailView` (cancel texts), `WorkflowPreview` (`module` prop),
  `approvals/ApprovalRequestView` + `approvalsApi` (obligation link, cache tags), `RegistryView`
  (real/demo switch), `auth/types` (`obligations.*`), `config/navigation.ts`, `config/api.config.ts`
  (`/obligations` is no longer demo-only), `services/obligations.service.ts` (demo calls marked
  `demo`), `store/services/api.ts` (`ObligationRecord` tag), `hooks/useRoutePrefetch.ts`,
  `tests/backend-services.test.ts`.
- Removed (unused after the rewrite): `ImportSourceModal`, obligation `schemas`, `workflow.ts`.

## Tests performed

- `tsc --noEmit`: no errors. `eslint src tests`: no problems.
- `vitest run`: 147 tests pass, including the new `tests/obligations.test.ts` (query strings, POST
  body, submit remarks, cancel reason, multipart attachment with document_type, 422 field errors
  keyed `items.0.unit_cost`, 409 problem code, summary and `allotment_class_id`, the demo service
  staying off the backend, the status table, the totals by status and month).
- `next build` in a separate copy (Ryan's dev server keeps `.next`): succeeds.
- Running backend through the dev server's data proxy: `/obligations` and `/allotments/summary`
  answer 401 problem details without a session. Signed-in flows (create, submit, approve, upload)
  still need a check with an account that has `obligations.manage`.
