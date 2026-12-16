# Appropriations: Revised COA field mapping

Which fields of the Revised Chart of Accounts (RCA) the Appropriations module
uses, read from the code and the local databases on 2026-12-16. Storage,
ownership and the import rules are in `REVISED_COA_REFERENCE_MAPPING.md`.

Source: eNGAS `rca_accounts`. eBudget reads a copy of it
(`reporting.engas_rca_accounts`) through `/api/v1/ebudget/revised-coa/*`.

## 1. Fields

"Required" means required for an account to be linked to an appropriation
line. A line itself can be saved without an account.

| Revised COA Field | Backend API Field | Appropriations Usage | Required |
|---|---|---|---|
| Account id | `id` (link: `rca_account_id`) | What the line's link stores. Never shown | Yes |
| UACS code (8 digits) | `uacs_code` | Shown with the title. Must equal the line's UACS object code and GAA column D. A copy is saved with the link | Yes |
| Account title | `name` (link: `account_title`) | Shown with the code. Must equal the UACS object's description and GAA column E, apart from case and spacing. A copy is saved with the link | Yes |
| Account code (dashed) | `code` | Searchable. Shown when an account has no UACS code | No |
| Classification | `account_type {id, code, name}` | Picker filter, list column, list filter, details | Yes |
| Sub-class | `sub_class` | Shown under the account, list filter, summary grouping | No |
| Group | `group_name` | Picker filter (through the heading's id), details, summary grouping | No |
| Level | `level`, `level_label`, `is_heading` | Only object codes (level 4, or no level with a UACS code) can be linked | Yes |
| Parent account | `parent_id`, `ancestors`, `children` | Hierarchy in the picker's filters and the details | No |
| COA status | `status` | Shown as Active, Inactive or "—". Inactive can't be linked | No, NULL is allowed |
| Switched on in eNGAS | `is_active` | Must be true to be linked | Yes |
| Description | `description` | Shown under the chosen account when there is one (empty on every imported account) | No |
| Order | `sort_order` | Order of the headings in the filters | No |
| Usable, and why not | `assignable`, `eligibility {status, label}` | Computed by eBudget's backend from the rules above | Computed |
| eBudget UACS object | `uacs_object_match` | Computed: the object of the same code, and whether its title matches. Choosing an account sets the line's UACS object to it | Computed |
| Normal balance, agency account mappings, history | not exposed to eBudget | Not used by Appropriations | No |

Master Data uses the same fields for UACS objects: `uacs_code` is the object's
code and `name` its description. The other master data (fiscal years,
organizations, PREXC items, fund sources, allotment classes) has no field in
the Revised COA, so nothing there is connected to it.

## 2. Status

- `status` has three values: active, inactive and NULL. NULL means COA's
  workbook gave none. It is stored, returned and filtered (`status=none`) as
  NULL and shown as "—". It is never read as active, inactive or approved.
- On 2026-12-16 all 819 usable accounts are Active and 60 object codes are
  Inactive. NULL is found only on the 141 headings and 9 accounts entered by
  hand.

## 3. GAA Upload

| Row | Result |
|---|---|
| D and E both match one usable account | Linked automatically after the import |
| D matches, E differs | "Description differs". GAA validation also reports E against the UACS object, so the row must be corrected first |
| D isn't found, is a heading, inactive, or has no eBudget UACS object | Listed with the reason. Not linked |
| E is the title of an account with another code | That code is suggested. Nothing is linked by title |
| E is the title of several usable accounts | Flagged as ambiguous, all of them listed. Three titles are shared this way, e.g. Computer Software (10801020 and 50606020) |

The uploaded cells are never changed by the check.

## 4. Open questions

1. **Allotment class against the account.** Nothing stops a line under
   Personnel Services (PS) from using a Maintenance and Other Operating
   Expenses account. In the local FY 2026 data 14 of 22 lines have an account
   outside their allotment class. Neither the RCA nor the existing code states
   a rule, so none was added.
2. **Non-expense accounts.** Lines can be linked to asset, liability, equity
   and income accounts, because existing lines use them (20102010, 30101010,
   40101010). Should new lines be limited to Expenses?
