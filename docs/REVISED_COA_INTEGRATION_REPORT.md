# Revised COA integration: report, second round (2026-12-16)

## 1. NGAS Revised COA changes since December 14
- The RCA record is unchanged. ngas-frontend added Description and Classification columns, filters (classification, level, status including "No status"), editing and deleting accounts, and tabs for account groups, classifications, types, mapping and history.
- Those groups and classifications belong to eNGAS's agency accounts, not to the RCA, so Appropriations doesn't use them.
- Data: 1,029 accounts, the same in eNGAS and in eBudget's copy (every row compared).

## 2. Required account fields
`id`, `uacs_code`, `name`, `account_type`, `level` and `is_active`. `status` may be NULL. Full table: `APPROPRIATIONS_REVISED_COA_MAPPING.md`.

## 3. APIs
- Classification of every API: `APPROPRIATIONS_API_INTEGRATION.md`, section 0.
- New endpoints: none were needed.
- Updated: `GET /appropriations` (`rca_linked`, `rca_heading`), `GET /revised-coa/accounts` (`matched`), `POST /appropriations/import/account-check` (`title_matches`, `title_ambiguous`), and the GAA import job (links exact matches once the import completes).

## 4. Database changes
None in this round. The two tables from December 14 are used as they are.

## 5. Pages and components
- New / Edit Appropriation: the account picker filters by classification and group, lists the accounts that can be chosen first, gives the reason for the others, and shows the chosen account's headings, level and status.
- Appropriations list: classification under each account, and a Revised COA filter.
- GAA Upload, Validate: accounts titled like column E, ambiguous titles flagged, and a count that no longer calls a row exact when its description differs.
- GAA Upload, Import: how many lines were linked, and a review of the rest.

## 6. Test and build results
- Backend: full suite 2,329 passed (15,221 assertions). After the last fix, the Revised COA and GAA import tests were run again: 55 passed. Pint and PHPStan are clean on the changed files.
- Frontend: 134 tests passed; TypeScript, ESLint and the production build are clean.
- Live API, local database, read-only: search, filters, details, hierarchy, paging, the new filters, the GAA check, 401, 404 and 422 answered as expected. This found an error in the `matched` filter, now fixed.
- Browser: list, filters, details, edit form and the GAA Upload steps, using the production build and a stand-in backend that replayed recorded API responses. The import outcome and two unmatched rows were made up for that check.

Not runtime-tested: signing in, then saving a line's account or importing a GAA file in the browser against the real backend. No working local login was available. Both are covered by the backend feature tests.

## 7. Remaining issues
1. Open rules: allotment class against account, and non-expense accounts (`APPROPRIATIONS_REVISED_COA_MAPPING.md`, section 4).
2. APP-2026-008 and -020 (20102010) need a code choice. APP-2026-010 and -011 have allotments, so their code can't change.
3. The GAA template's 11 sample rows use descriptions that don't match the RCA titles of their codes, so they are reported as errors if uploaded as they are.

---

# Revised COA integration: final report (2026-12-14)

The state on that date. Changes since: `APPROPRIATIONS_API_INTEGRATION.md`, section 0.

## 1. NGAS Revised COA findings
- eNGAS owns the RCA (`engas.rca_accounts`, 1,029 rows: 5 classifications, 30 sub-classes, 106 groups, 879 object codes of which 60 inactive, 9 unleveled starter rows). Stable id = `id`; 8-digit `uacs_code`; `status` active/inactive/NULL (NULL on every heading); separate `is_active`.
- eBudget can't call eNGAS's API (different guard) and the backend forbids cross-system DB reads; the sanctioned path is a shared report dataset. Details: `REVISED_COA_REFERENCE_MAPPING.md`.

## 2. Field mapping
RCA `id` → link `rca_account_id`; `uacs_code` ↔ eBudget `uacs_objects.code` and GAA column D; `name` ↔ `uacs_objects.description` and GAA column E (compared ignoring case and spacing); `level`/`parent_id`/`sub_class`/`group_name`/`account_type` → hierarchy and classification shown in the UI; `status` NULL → "—".

## 3. Existing APIs reused
`/appropriations` CRUD, `/appropriations/import/validate`, `/appropriations/imports` (+ status). Unchanged.

## 4. New APIs
`/revised-coa/status`, `/revised-coa/accounts` (search, filters, sort, pagination), `/revised-coa/accounts/tree`, `/revised-coa/accounts/{id}` (ancestors, children); `/appropriations/accounts`, `/appropriations/{id}/account` (GET/PUT/DELETE), `/appropriations/accounts/auto-link` (dry run by default), `/appropriations/summary`, `/appropriations/import/account-check`. See `APPROPRIATIONS_API_INTEGRATION.md`.

## 5. Updated APIs
None (Ryan asked that existing backend code stay untouched).

## 6. Migrations
- `reporting`: `engas_rca_accounts` (shared copy of the RCA).
- `ebudget`: `appropriation_account_links` (one row per linked line; FK to appropriations, cascade on delete; UACS code CHECK; title snapshot).
Run on the local dev databases on 2026-12-14 (both DONE).

## 7. Frontend pages
- New/Edit Appropriation: optional Revised COA account picker (searchable, code + title, breadcrumb, only matching accounts selectable; sets the UACS object).
- Appropriations list: account column with state badge, "Linked to Revised COA" card, "Link Revised COA accounts" action.
- Line details: account, headings, level, COA status, link state.
New files: `types/revisedCoa.ts`, `services/revisedCoaApi.ts`, `components/revised-coa/*`, `src/services/backend/revised-coa.service.ts`; edits to `AppropriationLineForm.tsx`, `AppropriationLinesView.tsx`, `endpoints.ts`, `api.ts` (two tag types), `services/backend/index.ts`.

## 8. GAA Upload changes
Validate step: informational "Revised COA account check" card (column D against the RCA, unmatched rows with reasons; never blocks). Import step: "Link Revised COA accounts" for the imported lines after completion. The upload/validate/import workflow is unchanged.

## 9. Test results
- Backend: 27 new tests pass; full suite 2,322 passed (15,111 assertions); Pint and PHPStan (level 8) clean on every new file. Project-wide PHPStan run was killed by the container's memory limit (parallel worker SIGKILL), not by an error.
- Frontend: `tsc` clean, `eslint` clean, vitest 125 passed (8 new), production build OK (built in a scratchpad copy; the dev server on :3000 untouched).
- Live API (2026-12-14, after registering the provider, migrating, sharing `engas.rca_accounts` with ebudget and syncing 1,029 rows): every new endpoint answered through the real routes, middleware and dev databases as the eBudget admin.
  - `status` → shared, 1,029 accounts, available. Search "traveling" → 3 (group heading + 50201010/50201020); `uacs_code`, `level=1` (5 classifications), `status=inactive` (60), `account_type_id` + `level` + `-code` sort, `tree` (1,029 nodes), show 36 (ancestors, sub-class, group) and 404 for an unknown id all correct. Account 36's code/title equal `engas.rca_accounts` row 36.
  - Link refusals: title mismatch, group heading, inactive account and wrong code each returned 422 with the reason; no link was written (0 rows).
  - Summary, accounts list, line account, auto-link dry run (22 checked, 22 title mismatches) and GAA account check all 200. Existing `GET /appropriations` still 200. No token → 401.
  - A successful link couldn't be shown on real data, because no local UACS object matches its Revised COA title (covered by the feature tests).
- UI not checked in a browser: the local test login (admin@ebudget.com) was rejected by the backend.

## 10. Remaining issues and configuration
1. Done: provider registered, migrations run, dataset shared, synced (the scheduler keeps it current).
2. A working eBudget login is needed to check the screens in a browser.
3. Done (Ryan's OK, 2026-12-14): the 11 eBudget UACS object titles were set to the RCA titles for their codes through the existing UpdateUacsObject action (audited, as Ryan). Old titles: 50201010 Salaries and Wages - Permanent, 50201020 Salaries and Wages - Casual, 50203010 PERA, 50204010 RA, 50205010 TA, 50299990 Other Personnel Benefits, 20101010 Office Supplies Expenses, 20102010 Information Technology Supplies, 20201010 Training Expenses, 30101010 Buildings and Other Structures, 40101010 Financial Expenses.
4. Done: auto-link linked all 22 FY 2026 lines (dry run first: 22 linkable, 0 unmatched). Line 1 now shows 50201010 Traveling Expenses - Local under Expenses › MOOE › Traveling Expenses; summary 22/22 linked; GAA check matches.

## Follow-up: lines moved to expense codes (2026-12-14, Ryan's OK)
Done through the existing API (PATCH line, then PUT account), as Ryan:
- New eBudget UACS objects: 50202010 Training Expenses, 50604040 Building and Other Structures Outlay (titles from the RCA).
- 20101010 (was "Office Supplies Expenses") → 50203010 Office Supplies Expenses: APP-2026-007, -016, -018.
- 20201010 (was "Training Expenses") → 50202010 Training Expenses: APP-2026-009, -013, -017, -019.
- 30101010 (was "Buildings and Other Structures", CO) → 50604040 Building and Other Structures Outlay (closest capital-outlay account; not an exact title match): APP-2026-021, -023.
All relinked; state "Linked".

Left as they are:
- APP-2026-010 (30101010) and APP-2026-011 (40101010): they have allotments, so their UACS object can't change (409 appropriation_allotted).
- APP-2026-008 and -020 (20102010, was "Information Technology Supplies"): the RCA has no object code with that title; needs Ryan's choice.
