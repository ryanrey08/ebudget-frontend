# Revised COA integration (Appropriations and Master Data)

How eBudget's Appropriations module uses eNGAS's Revised Chart of Accounts.
Field-level reference: `REVISED_COA_REFERENCE_MAPPING.md`. Endpoints:
`APPROPRIATIONS_API_INTEGRATION.md`.

## 1. Data flow

```
eNGAS rca_accounts (engas DB, owned by eNGAS)
   │  report feed engas.rca_accounts (EngasRcaAccountsFeed), reports:sync every 5 min + nightly full
   ▼
reporting DB engas_rca_accounts  ──(read-only reporting_read, only when eNGAS shared the dataset with ebudget)
   ▼
eBudget backend /api/v1/ebudget/revised-coa/*  and  appropriation_account_links (ebudget DB)
   ▼
ebudget-frontend (RTK Query) → Appropriations form, list, details, GAA upload
```

- eBudget never queries the `engas` connection and never calls eNGAS's API:
  the backend's rule is that cross-system reads go through the reporting
  database, and only datasets the owner shared.
- No account data is hard-coded or seeded in eBudget. What the screens show is
  whatever the last sync copied.

## 2. Storage

`ebudget.appropriation_account_links` (new table, one row per linked line):

| Column | Meaning |
|---|---|
| `appropriation_id` | PK, FK to `appropriations` (deleted with the line) |
| `rca_account_id` | eNGAS's account id (stable). Not a FK: the account lives in another database |
| `uacs_code`, `account_title` | Snapshot of the account when linked, so a later rename never rewrites the saved line silently; the API compares it with the account now (`state`) |
| `linked_by` | User who linked |

`reporting.engas_rca_accounts` (new reporting table): the shared copy of
`engas.rca_accounts` with the account type's code and name.

The `appropriations` table and its existing actions, requests and resources
are unchanged: an unlinked line works exactly as before.

## 3. Rules

- A line can take only a postable, usable account: object code (level 4, or
  unleveled with a UACS code), `is_active`, and COA status not `inactive`.
  NULL status is allowed and shown as "—".
- The account's UACS code must equal the line's UACS object code, and the
  account title must equal the object's description (ignoring case, spacing,
  spaces around `-` and `/`, and a trailing period). Never matched by title
  alone or by the "closest" title.
- Linking needs `appropriations.manage` and an open fiscal year.

## 4. Screens (ebudget-frontend)

| Where | What |
|---|---|
| New / Edit Appropriation (`AppropriationLineForm.tsx`) | Optional "Revised COA account" picker (`RevisedCoaAccountPicker`): search by UACS code or title, code and title together, classification › sub-class › group shown, filters by classification and account group. With nothing typed it lists the accounts that can be chosen; after a search the others found are listed too, disabled, with the reason. The chosen account shows its headings, level and COA status. Choosing one sets the line's UACS object to the matching one. On save the line is saved first, then the link is put or removed; a refused link is reported and the line stays saved. Allotted lines: only accounts with the line's code |
| Appropriations list (`AppropriationLinesView.tsx`) | "Revised COA Account" column with the classification and a badge when the link needs a look; a filter for linked, not linked, or one classification or sub-class; "Linked to Revised COA" stat card; "Link Revised COA accounts" (dry run, then confirm) |
| Line details | Account now, heading breadcrumb, level and COA status, link state, saved snapshot when different, the suggestion for unlinked lines |
| GAA Upload, Validate step | "Revised COA account check": column D of the rows to import against the Revised COA, rows that differ with the reason, and the accounts titled like column E (flagged when there are several). Informational, never blocks the import |
| GAA Upload, Import step | After a completed import, how many lines were linked automatically, and a review of the ones that weren't |
| Master Data, UACS Objects (`UacsObjectsView.tsx`) | How each object compares with the account of its code, with a filter and totals. "Add from Revised COA" adds objects for chosen accounts, or for all that the filters show. The form can fill code and title from an account, and says when the title differs. Objects outside the Revised COA can still be saved |

When the Revised COA isn't shared or synced yet, every one of these shows a
short notice and the module works as before.

## 5. Setting it up

1. Register `App\Providers\RevisedCoaServiceProvider` in backend-api
   `bootstrap/providers.php` (it adds the routes and the report feed).
2. Run the migrations (`make migrate`, or `php artisan migrate` in the app
   container): `engas_rca_accounts` (reporting) and
   `appropriation_account_links` (ebudget).
3. An eNGAS administrator shares dataset `engas.rca_accounts` with eBudget
   (`POST /api/v1/engas/reports/shares`).
4. Sync: `php artisan reports:sync engas.rca_accounts --now` (afterwards the
   scheduler keeps it current).
5. Fix eBudget's UACS objects so their descriptions match the Revised COA
   titles for the same codes. Done on
   2026-12-14 for the local database.
6. Optionally run "Link Revised COA accounts" for each fiscal year.

## 6. Known limits

- Links are made after the line is saved (two requests). If the link is
  refused, the line stays saved without an account and the user is told why.
- The GAA import's lines are linked by a second queued job, so for a moment
  after the import they show as not linked.
- Nothing compares the line's allotment class with the account's sub-class
  (see `APPROPRIATIONS_REVISED_COA_MAPPING.md`, open questions).
- `appropriations/summary`'s groupings by sub-class and group use the UACS
  code's prefix (`XYY00000`, `XYYZZ000`).
