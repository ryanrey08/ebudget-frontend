import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setApiSettings } from "@/lib/api/api-client";
import { toPlainApiError } from "@/lib/api/api-error";
import { isDemoOnlyPath } from "@/config/api.config";
import { BACKEND } from "@/lib/api/endpoints";
import { appropriationAccountsService, appropriationLinesService, masterDataService, revisedCoaService, uacsObjectAccountsService } from "@/services/backend";
import { LINK_STATE_TONE, rcaLabel, rcaStatusLabel, sameTitle } from "@/features/appropriations/types/revisedCoa";

/** Revised COA services against a fetch stub shaped like backend-api's routes/ebudget-revised-coa.php. */
const BASE = "/api/v1";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const account = {
  id: 1004,
  code: "5-02-01-010",
  uacs_code: "50201010",
  name: "Traveling Expenses - Local",
  level: 4,
  level_label: "Object Code",
  is_heading: false,
  status: null,
  is_active: true,
};

describe("revised COA services", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    setApiSettings({ mode: "real", baseUrl: BASE, timeoutMs: 1000, demoModules: true });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    setApiSettings(null);
    vi.unstubAllGlobals();
  });

  it("lists accounts with only the filters that are set", async () => {
    fetchMock.mockResolvedValue(json({ data: [account], links: {}, meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 } }));
    const page = await revisedCoaService.accounts({ search: "travel", uacs_code: undefined, assignable: 1, with_match: 1, per_page: 50, sort: "uacs_code" });
    expect(page.items).toEqual([account]);
    expect(page.total).toBe(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/revised-coa/accounts?search=travel&assignable=1&with_match=1&per_page=50&sort=uacs_code`);
  });

  it("asks for only the accounts a line can be linked to with matched=1", async () => {
    fetchMock.mockResolvedValue(json({ data: [], links: {}, meta: { current_page: 1, per_page: 50, total: 0, last_page: 1 } }));
    await revisedCoaService.accounts({ account_type_id: 5, parent_id: 156, matched: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/revised-coa/accounts?account_type_id=5&parent_id=156&matched=1`);
  });

  it("filters appropriation lines by their link, sending rca_linked=0", async () => {
    fetchMock.mockImplementation(async () => json({ data: [], links: {}, meta: { current_page: 1, per_page: 15, total: 0, last_page: 1, total_amount: "0.00" } }));
    await appropriationLinesService.list({ rca_linked: 0 });
    await appropriationLinesService.list({ rca_heading: "50200000" });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([`${BASE}/appropriations?rca_linked=0`, `${BASE}/appropriations?rca_heading=50200000`]);
  });

  it("asks for the lines of a page as repeated appropriation_ids[]", async () => {
    fetchMock.mockResolvedValue(json({ data: [], links: {}, meta: { current_page: 1, per_page: 3, total: 0, last_page: 1 } }));
    await appropriationAccountsService.list({ appropriation_ids: [3, 7, 9], per_page: 3 });
    const url = decodeURIComponent(fetchMock.mock.calls[0][0] as string);
    expect(url).toBe(`${BASE}/appropriations/accounts?per_page=3&appropriation_ids[]=3&appropriation_ids[]=7&appropriation_ids[]=9`);
  });

  it("links with PUT and the account id, unlinks with DELETE", async () => {
    fetchMock.mockResolvedValueOnce(json({ data: { appropriation_id: 5, state: "current" } }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await appropriationAccountsService.link(5, 1004);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/appropriations/5/account`);
    expect(fetchMock.mock.calls[0][1].method).toBe("PUT");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ rca_account_id: 1004 });
    await appropriationAccountsService.unlink(5);
    expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
  });

  it("keeps the 422 reason when the backend refuses a link", async () => {
    fetchMock.mockResolvedValue(
      json({ message: "The account title doesn't match.", errors: { rca_account_id: ["50201010 is “Traveling Expenses - Local” in the Revised COA."] } }, 422),
    );
    const error = (await appropriationAccountsService.link(5, 1004).catch(toPlainApiError)) as ReturnType<typeof toPlainApiError>;
    expect(error).toMatchObject({ status: 422 });
    expect(error.fieldErrors?.rca_account_id).toContain("Traveling Expenses - Local");
  });

  it("keeps the summary next to the rows of the GAA account check", async () => {
    const body = { data: [{ row: 2, uacs_object_code: "50201010", uacs_object_description: null, description_matches: null, match: null, title_matches: [], title_ambiguous: false }], summary: { lines: 1, matched: 0, title_ambiguous: 0, by_status: { not_found: 1 } } };
    fetchMock.mockResolvedValue(json(body));
    const result = await appropriationAccountsService.gaaCheck([{ row: 2, uacs_object_code: "50201010", uacs_object_description: null }]);
    expect(result).toEqual(body);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/appropriations/import/account-check`);
  });

  it("passes on revised_coa_not_shared", async () => {
    fetchMock.mockResolvedValue(json({ status: 409, code: "revised_coa_not_shared", detail: "eNGAS hasn't shared the Revised Chart of Accounts with eBudget." }, 409));
    const error = await revisedCoaService.accounts({}).catch(toPlainApiError);
    expect(error).toMatchObject({ status: 409, problemCode: "revised_coa_not_shared" });
  });

  it("compares UACS objects with their accounts and keeps the summary", async () => {
    const body = { data: [], summary: { uacs_objects: 13, matched: 13, by_status: { matched: 13 }, accounts_without_object: 806 } };
    fetchMock.mockImplementation(async () => json(body));
    expect(await uacsObjectAccountsService.list([3, 7])).toEqual(body);
    await uacsObjectAccountsService.list([]);
    expect(fetchMock.mock.calls.map((c) => decodeURIComponent(c[0] as string))).toEqual([
      `${BASE}/master-data/uacs-objects/accounts?uacs_object_ids[]=3&uacs_object_ids[]=7`,
      `${BASE}/master-data/uacs-objects/accounts`,
    ]);
  });

  it("adds UACS objects from account ids and returns what was skipped", async () => {
    const result = { created: [{ id: 15, code: "50101010", description: "Salaries and Wages - Regular", is_active: true }], skipped: [{ rca_account_id: 5, account: null, reason: "Not in the Revised COA" }], remaining: 0 };
    fetchMock.mockResolvedValue(json({ data: result }, 201));
    expect(await uacsObjectAccountsService.addFromAccounts([10, 5])).toEqual(result);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/master-data/uacs-objects/from-accounts`);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ rca_account_ids: [10, 5] });
  });

  it("adds the next accounts without an object, only those the filters show", async () => {
    fetchMock.mockImplementation(async () => json({ data: { created: [], skipped: [], remaining: 606 } }));
    expect((await uacsObjectAccountsService.addNext({ search: undefined })).remaining).toBe(606);
    await uacsObjectAccountsService.addNext({ search: "salaries", account_type_id: 5 });
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body))).toEqual([{ all: true }, { all: true, search: "salaries", account_type_id: 5 }]);
  });

  it("filters UACS objects by how they compare", async () => {
    fetchMock.mockResolvedValue(json({ data: [], links: {}, meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 } }));
    await masterDataService.uacsObjects.list({ rca_match: "title_mismatch" });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/master-data/uacs-objects?rca_match=title_mismatch`);
  });

  it("is never answered by the demo API", () => {
    for (const path of [BACKEND.revisedCoaStatus, BACKEND.revisedCoaAccounts, BACKEND.revisedCoaTree, BACKEND.appropriationAccounts, BACKEND.appropriationSummary, BACKEND.gaaAccountCheck, BACKEND.appropriationAccount(1), BACKEND.uacsObjectAccounts, BACKEND.uacsObjectAccountCandidates, BACKEND.uacsObjectsFromAccounts]) {
      expect(isDemoOnlyPath(path)).toBe(false);
    }
  });
});

describe("revised COA display", () => {
  it("shows code and title together and NULL status as a dash", () => {
    expect(rcaLabel(account)).toBe("50201010 · Traveling Expenses - Local");
    expect(rcaLabel({ code: "5-02-01", uacs_code: null, name: "Traveling Expenses" })).toBe("5-02-01 · Traveling Expenses");
    expect(rcaStatusLabel(null)).toBe("—");
    expect(rcaStatusLabel("inactive")).toBe("Inactive");
    expect(LINK_STATE_TONE.current).toBe("green");
    expect(LINK_STATE_TONE.missing).toBe("red");
  });
});

describe("sameTitle", () => {
  it("ignores case, spacing and a trailing period, and nothing else (AccountTitle on the backend)", () => {
    expect(sameTitle("Cash - Collecting  Officers.", "cash-collecting officers")).toBe(true);
    expect(sameTitle("Regional Offices/Staff Bureaus", "Regional Offices / Staff Bureaus")).toBe(true);
    expect(sameTitle("Communication", "Communications")).toBe(false);
    expect(sameTitle("", "Training Expenses")).toBe(false);
  });
});

describe("RTK Query endpoint names", () => {
  it("are unique across the injected APIs (injectEndpoints keeps the first one silently)", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/Api\.ts$/.test(name)) files.push(path);
      }
    };
    walk(join(process.cwd(), "src"));
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const file of files) {
      for (const [, name] of readFileSync(file, "utf8").matchAll(/^\s{4}(\w+): build\.(?:query|mutation)/gm)) {
        if (seen.has(name)) duplicates.push(`${name}: ${seen.get(name)} and ${file}`);
        else seen.set(name, file);
      }
    }
    expect(files.length).toBeGreaterThan(5);
    expect(duplicates).toEqual([]);
  });
});
