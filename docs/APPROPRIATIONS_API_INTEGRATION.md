# Appropriations API integration (eBudget)

All paths are under `/api/v1/ebudget`, behind `auth:ebudget` (the session
token from the Next.js auth proxy) and `AppropriationPolicy`:
`appropriations.view` to read, `appropriations.manage` to change. The frontend
calls them through the data proxy (`/api/v1/...`) with
`src/services/backend/*` and RTK Query (`src/features/appropriations/services`).
Errors are `application/problem+json` with a `code`; 422 has `errors` per field.

Field mapping: `APPROPRIATIONS_REVISED_COA_MAPPING.md`. Design and rules:
`REVISED_COA_INTEGRATION.md`. Last checked 2026-12-16.

## 0. Classification of the APIs

| API | Status on 2026-12-16 | What was done |
|---|---|---|
| `/revised-coa/status`, `/accounts/tree`, `/accounts/{id}` | Existing and correct | Nothing |
| `GET /revised-coa/accounts` | Existing but needed updating | New filter `matched=1` |
| `/appropriations/{id}/account` (GET, PUT, DELETE), `GET /appropriations/accounts`, `POST /appropriations/accounts/auto-link`, `GET /appropriations/summary` | Existing and correct | Nothing |
| `GET /appropriations` | Existing but needed updating | New filters `rca_linked`, `rca_heading` |
| `POST /appropriations`, `GET` / `PATCH` / `DELETE /appropriations/{id}` | Existing and correct | Nothing. A line's account is stored through `/appropriations/{id}/account` |
| `POST /appropriations/import/account-check` | Partially implemented (no title candidates, no ambiguity) | New `title_matches`, `title_ambiguous`, `summary.title_ambiguous` |
| `POST /appropriations/imports` | Partially implemented (lines were never linked) | A completed import now queues `LinkImportedAppropriationAccounts`. Request and response are unchanged |
| `POST /appropriations/import/validate`, `GET /appropriations/imports/{ulid}` | Existing and correct | Nothing |
| eNGAS account groups, account classifications, COA mapping and history, RCA create/edit/delete/import | Not applicable | They manage eNGAS's agency accounts or the RCA itself. eBudget only reads the RCA |

Missing: none for Appropriations. For Master Data, three endpoints were
missing and were added (section 2, "UACS objects"), and
`GET /master-data/uacs-objects` got the `rca_match` filter. No table was added.

## 1. Existing endpoints

backend-api `routes/ebudget.php`, `AppropriationController`,
`AppropriationImportController`.

| Method | Path | Use |
|---|---|---|
| GET | `/appropriations` | Lines of a fiscal year, filterable (`fiscal_year_id`, `organization_id`, `allotment_class_id`, `fund_source_id`, `type`, `level`, `search`, `rca_linked` 0/1, `rca_heading` = the 8-digit UACS code of a classification, sub-class or group, e.g. `50200000`), paginated; `meta.total_amount` |
| POST | `/appropriations` | Create a line |
| GET | `/appropriations/{id}` | One line |
| PATCH | `/appropriations/{id}` | Change a line (codes locked once allotted) |
| DELETE | `/appropriations/{id}` | Delete a line without an allotment |
| POST | `/appropriations/import/validate` | GAA upload: parse and validate the workbook (multipart `file`), saves nothing |
| POST | `/appropriations/imports` | GAA upload: queue the import of the (corrected) lines. Once completed, a second job links the lines whose code and title match exactly, as the uploader. It never fails or undoes the import, and does nothing while the Revised COA isn't available |
| GET | `/appropriations/imports/{ulid}` | Import job status, errors, imported count |

## 2. Revised COA endpoints

In their own files (`routes/ebudget-revised-coa.php`, mounted by
`App\Providers\RevisedCoaServiceProvider` with the same prefix, middleware and
route-name prefix as `routes/ebudget.php`).

### Revised Chart of Accounts (read-only)

eNGAS owns the accounts. eBudget reads the reporting copy (dataset
`engas.rca_accounts`) once eNGAS shares it. Until then these answer **409
`revised_coa_not_shared`**, and **409 `revised_coa_not_synced`** while the
copy is empty. `status` never fails.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/revised-coa/status` | view | `{shared, accounts, last_synced_at, available}` |
| GET | `/revised-coa/accounts` | view | Paginated. `search` (code, UACS code, title, description), `uacs_code`, `account_type_id` (classification), `level` 1–4, `parent_id`, `roots=1`, `status` `active`/`inactive`/`none` (NULL), `assignable` 0/1, `matched=1` (only accounts with an eBudget UACS object of the same code and title), `with_match=1` (adds `uacs_object_match`), `sort` `code`/`uacs_code`/`name`/`level`/`sort_order` (prefix `-` for descending), `page`, `per_page` ≤ 100 |
| GET | `/revised-coa/accounts/tree` | view | Every account, lean, COA's order; optional `account_type_id` |
| GET | `/revised-coa/accounts/{id}` | view | One account with `ancestors` (top first), `children` and `uacs_object_match`; 404 when unknown |

Account shape: `id` (eNGAS's id, the value a link stores), `code`,
`uacs_code`, `name`, `description`, `level`, `level_label`, `is_heading`,
`status` (`active`/`inactive`/**null**), `is_active`, `account_type{id,code,name}`,
`parent_id`, `sub_class`, `group_name`, `sort_order`, `assignable`,
`eligibility{status,label}` (why it can't be assigned), `source_updated_at`.

### A line's account

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/appropriations/accounts` | view | Paginated links. `fiscal_year_id`, `appropriation_ids[]` (≤ 200), `linked` 0/1 |
| GET | `/appropriations/{id}/account` | view line | The line's link, the account as it is now, its ancestors, a `state`, and for an unlinked line the `suggestion` its UACS object would match |
| PUT | `/appropriations/{id}/account` | update line | Body `{rca_account_id}`. 422 on `rca_account_id` when the account is unknown, a heading, inactive, has another UACS code than the line's object, or its title differs from the object's description. 409 `fiscal_year_not_open` for a closed year. No-op when unchanged |
| DELETE | `/appropriations/{id}/account` | update line | 204 |
| POST | `/appropriations/accounts/auto-link` | create | Scope: `fiscal_year_id`, `appropriation_import_id` or `appropriation_ids[]`. `apply` false (default) is a dry run. Links unlinked lines only where code **and** title match; returns `{applied, checked, linked, unmatched, skipped_closed, by_status, lines[≤500], truncated}` |
| POST | `/appropriations/import/account-check` | create | GAA upload: `lines[{row, uacs_object_code, uacs_object_description}]` → per row `match`, `description_matches`, `title_matches[]` (usable accounts under other codes whose title equals the description; only for rows that don't match fully) and `title_ambiguous`, plus `summary{lines, matched, title_ambiguous, by_status}`. `matched` counts code matches; check `description_matches` too. Saves nothing |

Link `state`: `current` (Linked), `changed` (code or title changed in the
Revised COA since linking), `inactive` (no longer assignable), `missing`
(removed from the Revised COA), `uacs_object_changed` (the line's UACS object
no longer has the linked code), `unlinked`. `verified: false` means the Revised
COA couldn't be read, so `state` only says linked or not.

Match `status`: `matched`, `not_found`, `heading`, `no_uacs_code`, `inactive`,
`no_uacs_object` (no eBudget UACS object with that code), `title_mismatch`.

Link and unlink are audited (`appropriation.account_linked`,
`appropriation.account_unlinked`).

### UACS objects (Master Data)

Permissions are those of UACS objects, not of appropriations.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/master-data/uacs-objects/accounts` | `uacs_objects.view` | `uacs_object_ids[]` (≤ 100) → per object `match` and `account`; `summary{uacs_objects, matched, by_status, accounts_without_object}` covers every object |
| GET | `/master-data/uacs-objects/account-candidates` | `uacs_objects.manage` | Usable accounts without a UACS object. Filters and sorting of `/revised-coa/accounts` |
| POST | `/master-data/uacs-objects/from-accounts` | `uacs_objects.manage` | `{rca_account_ids}` (≤ 200) → `{created, skipped[{rca_account_id, account, reason}]}`. Existing objects never change. `{all: true, search?, account_type_id?, parent_id?}` adds the candidates instead, 200 per request; repeat while `remaining` isn't 0 |

### Summaries

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/appropriations/summary` | view | `fiscal_year_id` (required), `organization_id`. Totals (`lines`, `amount`), `linked` / `unlinked`, `by_allotment_class`, `by_fund_source`, `by_account_sub_class`, `by_account_group` (sub-class and group from the UACS code's prefix, titled from the Revised COA) |

## 3. Updated endpoints

All additions are optional query parameters or extra response fields, so
existing callers are unaffected: `GET /appropriations`,
`GET /revised-coa/accounts`, `POST /appropriations/import/account-check` (see
section 0). Validation: `rca_heading` must look like `d0000000`, `ddd00000` or
`ddddd000`, otherwise 422.

## 4. Frontend mapping

| Endpoint | Service | RTK Query hook |
|---|---|---|
| `/revised-coa/status` | `revisedCoaService.status` | `useGetRevisedCoaStatusQuery` |
| `/revised-coa/accounts` | `revisedCoaService.accounts` | `useGetRevisedCoaAccountsQuery` |
| `/revised-coa/accounts/tree` | `revisedCoaService.tree` | `useGetRevisedCoaTreeQuery` |
| `/revised-coa/accounts/{id}` | `revisedCoaService.account` | `useGetRevisedCoaAccountQuery` |
| `/appropriations/accounts` | `appropriationAccountsService.list` | `useGetAppropriationAccountsQuery` |
| `/appropriations/{id}/account` | `.get` / `.link` / `.unlink` | `useGetAppropriationAccountQuery`, `useLinkAppropriationAccountMutation`, `useUnlinkAppropriationAccountMutation` |
| `/appropriations/accounts/auto-link` | `.autoLink` | `useAutoLinkAppropriationAccountsMutation`; `useGetImportUnlinkedQuery` (dry run for one import, shown after it completes) |
| `/appropriations/summary` | `.summary` | `useGetAppropriationAccountSummaryQuery` |
| `/appropriations/import/account-check` | `.gaaCheck` | `useCheckGaaAccountsMutation` |
| `/appropriations` | `appropriationLinesService.list` | `useGetAppropriationLinesQuery` |
| `/master-data/uacs-objects/accounts` | `uacsObjectAccountsService.list` | `useGetUacsObjectAccountsQuery` |
| `/master-data/uacs-objects/account-candidates` | `.candidates` | `useGetUacsObjectAccountCandidatesQuery` |
| `/master-data/uacs-objects/from-accounts` | `.addFromAccounts` | `useAddUacsObjectsFromAccountsMutation` |
| same, with `all` | `.addNext` | `useAddNextUacsObjectsMutation` |

Cache: adding, changing or deleting a UACS object refreshes the accounts a
line can take and the lines' links. Linking, unlinking and auto-linking refresh the links, the summary and
the line list (it can be filtered by link).

Errors shown to the user: 409 `revised_coa_not_shared` / `revised_coa_not_synced`
as a notice (the module keeps working without accounts); 422 on
`rca_account_id` next to the field; a failed account list inside the picker.
