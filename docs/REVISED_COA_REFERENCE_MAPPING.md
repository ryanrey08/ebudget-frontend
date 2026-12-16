# Revised COA reference mapping (for eBudget Appropriations)

How the Revised Chart of Accounts (RCA) is stored, served and shown in eNGAS,
and what of it eBudget's Appropriations module needs. Everything below was
read from the code and the local databases on 2026-12-14. Nothing here is
assumed from a design.

Sources inspected:

| Project | Where |
|---|---|
| ngas-frontend | `src/features/coa/` (`rcaTypes.ts`, `components/ChartOfAccountsView.tsx`, `RcaAccountFormModal.tsx`, `RcaImportModal.tsx`), `src/services/api/endpoints/rcaApi.ts`, `docs/REVISED_COA_API_INTEGRATION.md`, `docs/REVISED_COA_IMPORT.md` (uncommitted work in that repo) |
| backend-api | `app/Models/Engas/RcaAccount.php`, `app/Enums/Engas/RcaAccountLevel.php`, `RcaAccountStatus.php`, `app/Http/Controllers/Api/V1/Engas/RcaAccountController.php`, `RcaAccountResource.php`, `ListRcaAccountsRequest.php`, `routes/engas.php`, migrations `database/migrations/engas/2026_11_25_000900_*`, `2026_12_14_000100_*`, `2026_12_14_000200_*` (the last two and the import code are uncommitted) |
| Local PostgreSQL | databases `engas` (owner of the RCA), `ebudget`, `reporting` |

## 1. Ownership and access

- The RCA is **owned by eNGAS**. It lives in the `engas` PostgreSQL database,
  table `rca_accounts`, and is changed only through eNGAS endpoints
  (`/api/v1/engas/chart-of-accounts/rca-accounts…`) or the eNGAS Excel import.
- eBudget has its **own database** (`ebudget`) and its own guard
  (`auth:ebudget`). An eBudget token is rejected by every eNGAS route, so
  ebudget-frontend cannot call the eNGAS RCA endpoints with its own session.
- The backend's rule (backend-api `.claude/skills/laravel-senior-engineer/references/database.md`):
  *"Code for one system never queries another system's connection: cross-system
  reads go through the reporting database."* The reporting database is filled
  by report feeds (`App\Contracts\Reports\ReportFeed`, `config/reports.php`,
  `php artisan reports:sync`, every 5 minutes plus a nightly full rebuild). A
  dataset is readable by another system only after its owner shares it
  (`report_shares`, `POST /api/v1/engas/reports/shares`).
- On 2026-12-14 no feed was configured (`config/reports.php` lists none), so no
  RCA data reached the reporting database yet.

## 2. The account record (`engas.rca_accounts`)

| Column | Type | Meaning | Rules |
|---|---|---|---|
| `id` | bigint | **The stable account identifier.** Never reused; an account referenced anywhere cannot be deleted (409 `rca_account_in_use`) | PK |
| `account_type_id` | bigint FK → `account_types` | Classification (1 Assets, 2 Liabilities, 3 Equity, 4 Income, 5 Expenses). Equals the first UACS digit for imported rows | NOT NULL, restrict on delete |
| `code` | varchar(50) | Dashed account code. Object codes `5-02-01-010`; imported headings `5-00-00-000`/`5-02-00-000`/`5-02-01-000`, seeded headings `5-02`/`5-02-01` | unique (case-insensitive), not blank |
| `uacs_code` | char(8) | **The 8-digit UACS code** (`50201010`). The verified identity of an imported account | `^[0-9]{8}$`, unique where not NULL. NULL on hand-entered accounts |
| `name` | varchar(255) | **Account Title** | not blank |
| `description` | text | Account Description | NULL or not blank. Empty on every imported row |
| `level` | smallint | 1 Classification, 2 Sub-Class, 3 Group, 4 Object Code | 1–4 or NULL (hand-entered) |
| `parent_id` | bigint FK → self | The heading above (object code → group → sub-class → classification) | not self, restrict on delete |
| `sub_class`, `group_name` | varchar(255) | Labels of the sub-class and group, for search/display | NULL or not blank |
| `status` | varchar(20) | COA's own status from the workbook: `active`, `inactive`, or **NULL = the source gave none** | CHECK in (`active`,`inactive`) |
| `is_active` | boolean | eNGAS's own switch (whether the account may be used) | default true |
| `sort_order` | integer | COA's order in the source list | default 0 |
| `created_at`, `updated_at` | timestamp | `updated_at` moves on every change | |

Relationships:

- **Parent/child**: `parent_id` (self). `RcaAccount::isHeading()` is true for
  levels 1–3: a heading only groups accounts. Only an object code (level 4)
  or a hand-entered account with no level is meant to be posted to.
- **Account type**: `account_type_id` → `account_types` (code, name,
  `normal_balance`).
- **Agency accounts**: `coa_mappings` (agency `accounts` ↔ `rca_accounts`,
  effective-dated). Not needed by eBudget.
- **Imports**: `rca_account_imports` / `rca_account_import_rows`
  (`rca_account_id` is a plain column, not a FK).

### Hierarchy derived from the UACS code

`RcaAccountLevel::fromUacs()` / `headingOf()`:

| Level | UACS shape | Example | Dashed code |
|---|---|---|---|
| 1 Classification | `X0000000` | `50000000` Expenses | `5-00-00-000` |
| 2 Sub-Class | `XYY00000` | `50200000` Maintenance and Other Operating Expenses | `5-02-00-000` |
| 3 Group | `XYYZZ000` | `50201000` Traveling Expenses | `5-02-01-000` |
| 4 Object Code | `XYYZZNNN` | `50201010` Traveling Expenses - Local | `5-02-01-010` |

### Status handling (verified)

- `status` NULL means *not given by COA's list*. Every heading row (141) has
  NULL status. The 9 hand-entered starter rows also have NULL status (and NULL
  level and `uacs_code`).
- ngas-frontend shows NULL as "—", never as Active or Inactive
  (`rcaStatusLabel`). A blank status in a re-import never clears an existing
  status.
- `is_active` is separate from `status`. The import sets `is_active` from
  Status only when Status is given.
- **Rule for eBudget**: an account can be assigned to an appropriation only
  when it is postable (`level` 4, or `level` NULL with a UACS code), has
  `is_active = true` and `status` is not `inactive`. NULL status on a postable
  account is allowed (the source simply gave none). Headings are never
  assignable.

## 3. Local data (2026-12-14)

`engas.rca_accounts`: 1,029 rows, 1,020 with a UACS code.

| Level | Status | Rows |
|---|---|---|
| 1 Classification | NULL | 5 |
| 2 Sub-Class | NULL | 30 |
| 3 Group | NULL | 106 |
| 4 Object Code | active | 819 |
| 4 Object Code | inactive | 60 |
| NULL (hand-entered starter seed) | NULL | 9 |

The 9 unleveled rows are starter-seed accounts whose titles disagreed with
COA's workbook (for example `1-01-02-010` "Cash in Bank-Local Currency,
Current Account", `5-01-02-010` "Personnel Economic Relief Allowance
(PERA)"). They have no UACS code and were left for manual review by the eNGAS
import (see ngas-frontend `docs/REVISED_COA_IMPORT.md` §7). 15 workbook rows
were not imported for the same reason (including the seven rows that share
UACS `10401010`).

## 4. The eNGAS API (reference only)

Base `/api/v1/engas/chart-of-accounts`, `auth:engas`, permissions
`rca_accounts.view` / `rca_accounts.manage`.

| Method | Path | Notes |
|---|---|---|
| GET | `/rca-accounts` | Paginated. `search` (code, UACS, name, description), `account_type_id`, `level`, `parent_id`, `roots`, `status` (`active`/`inactive`/`none`), `is_active`, `normal_balance`, `unmapped`, `sort` (`code` default, `name`, `level`, `sort_order`; `-` prefix = descending), `page`, `per_page` |
| GET | `/rca-accounts/tree` | Every account, lean, COA's order (about 1,000 rows) |
| GET | `/rca-accounts/{id}` | One account, with `ancestors` (top first) and `children_count` |
| POST/PATCH/DELETE | `/rca-accounts…` | eNGAS-only maintenance |
| … | `/rca-account-imports…` | Excel import (upload/preview/commit) |

Account shape (`RcaAccountResource`): `id`, `account_type{id,code,name,normal_balance}`,
`code`, `uacs_code`, `name`, `description`, `level`, `level_label`,
`is_heading`, `parent_id`, `parent{id,code,uacs_code,name,level}`,
`ancestors[]` (show only), `sub_class`, `group_name`, `status`, `is_active`,
`sort_order`, `mappings_count`, `children_count`, `created_at`, `updated_at`.

## 5. How ngas-frontend shows it

- **Tree view** (no filter): classifications expanded, sub-classes/groups
  collapsible, COA's order, built client-side from `parent_id`.
- **Filtered list** (any search/filter): server-paginated, 50 a page, sortable
  by code, title and level; columns Code, UACS, Title, Description, Parent,
  Level, Status. Filters: classification (account type), level, status
  (Active, Inactive, No status).
- **Details panel**: ancestor breadcrumb (clickable), sub-accounts, UACS code,
  status, description.
- Code and title are always shown together (`50201010 · Traveling Expenses -
  Local`). The UI never derives a title from a code or the other way round.

eBudget reuses this *presentation*, not the component: code + title together,
classification breadcrumb, "—" for NULL status, headings not selectable.

## 6. What eBudget has today

`ebudget.appropriations` (one row per line) points at eBudget's own master
data: `uacs_object_id` → `ebudget.uacs_objects` (`code` varchar(20), unique
case-insensitive; `description`; `is_active`). Nothing links a line to the
RCA. ebudget-frontend's Appropriations form picks the UACS object from
`/master-data/uacs-objects`; the GAA upload matches column D (UACS Object
Code) against `uacs_objects.code` and ignores column E (description) for
matching.

**Finding: none of the 11 local eBudget UACS objects agrees with the RCA.**
They use COA's 8-digit codes but other titles:

| eBudget `uacs_objects` | RCA title for that code |
|---|---|
| 20101010 Office Supplies Expenses | Accounts Payable |
| 20102010 Information Technology Supplies | Treasury Bills Payable |
| 20201010 Training Expenses | Due to BIR |
| 30101010 Buildings and Other Structures | Accumulated Surplus/(Deficit) |
| 40101010 Financial Expenses | Income Tax |
| 50201010 Salaries and Wages - Permanent | Traveling Expenses - Local |
| 50201020 Salaries and Wages - Casual | Traveling Expenses - Foreign |
| 50203010 Personnel Economic Relief Allowance (PERA) | Office Supplies Expenses |
| 50204010 Representation Allowance (RA) | Water Expenses |
| 50205010 Transportation Allowance (TA) | Postage and Courier Services |
| 50299990 Other Personnel Benefits | Other Maintenance and Operating Expenses |

The 22 local appropriation lines use these objects. They are template/test
data, so **no existing line can be linked to an RCA account automatically**:
linking by code would pair each line with an account of another title.

## 7. Requirements for the integration

1. eBudget reads the RCA through the reporting database (an `engas.rca_accounts`
   feed shared with eBudget), never through the `engas` connection.
2. An appropriation line stores the **RCA `id`** as its account reference,
   plus a snapshot of the UACS code and title it was linked with, so a later
   rename or deactivation in eNGAS never silently rewrites a saved line.
3. Code and title always come from the same RCA record. Matching is by
   **UACS code**, and a match whose title disagrees with eBudget's UACS object
   is refused (never by title alone, never "closest" title).
4. Only postable, usable accounts (section 2, status rule) can be assigned.
5. NULL status is preserved and shown as "—".
6. Existing lines keep working unlinked; linking is explicit or happens when a
   line's UACS object matches the RCA exactly.
7. GAA upload: column D is matched to the RCA by UACS code; mismatches are
   reported per row, and an imported line is linked only on an exact match.
