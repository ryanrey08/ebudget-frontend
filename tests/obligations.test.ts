import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setApiSettings } from "@/lib/api/api-client";
import { toPlainApiError } from "@/lib/api/api-error";
import { allotmentRecordsService, obligationRecordsService } from "@/services/backend";
import { obligationsService } from "@/services/obligations.service";
import { summarizeObligations } from "@/features/obligation-management/records/summary";
import { obligationCan, type ObligationRecord } from "@/features/obligation-management/types/records";

/** Obligations (ORS) and the allotment summary against a fetch stub shaped like backend-api main. */
const BASE = "/api/v1";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const record = (over: Partial<ObligationRecord>): ObligationRecord =>
  ({
    id: "01O",
    obligation_no: "OBL-2026-001",
    status: "draft",
    status_label: "Draft",
    fiscal_year_id: "01F",
    obligation_date: "2026-03-15",
    allotment_id: "01A",
    allotment_release_id: null,
    organization_id: 1,
    payee: { name: "ABC", tin: null, address: null },
    particulars: "Supplies",
    app_no: null,
    pr_no: null,
    po_no: null,
    procurement_mode: null,
    project_activity: null,
    remarks: null,
    total_amount: "100.00",
    approval: null,
    obligated_at: null,
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2026-03-15T00:00:00Z",
    updated_at: "2026-03-15T00:00:00Z",
    ...over,
  }) as ObligationRecord;

describe("obligation services", () => {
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

  it("lists with the documented filters and keeps meta.total_amount", async () => {
    fetchMock.mockResolvedValue(json({ data: [record({})], links: {}, meta: { current_page: 1, per_page: 15, total: 1, last_page: 1, total_amount: "100.00" } }));
    const page = await obligationRecordsService.list({ fiscal_year_id: "01F", status: "pending", search: "", organization_id: 3, per_page: 15 });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/obligations?fiscal_year_id=01F&status=pending&organization_id=3&per_page=15`);
    expect(page.meta).toEqual({ total_amount: "100.00" });
  });

  it("creates, submits with remarks and cancels with a reason", async () => {
    fetchMock.mockImplementation(async () => json({ data: record({}) }, 201));
    await obligationRecordsService.create({
      allotment_id: "01A",
      allotment_release_id: null,
      obligation_date: "2026-03-15",
      organization_id: 1,
      payee_name: "ABC",
      payee_tin: "123-456-789",
      payee_address: null,
      particulars: "Supplies",
      app_no: null,
      pr_no: null,
      po_no: null,
      procurement_mode: null,
      project_activity: null,
      remarks: null,
      items: [{ uacs_object_id: 5, particulars: "Bond paper", quantity: 2, unit: "ream", unit_cost: "50.00" }],
      applicable_documents: ["purchase_request"],
    });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/obligations`);
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).items[0]).toEqual({ uacs_object_id: 5, particulars: "Bond paper", quantity: 2, unit: "ream", unit_cost: "50.00" });

    await obligationRecordsService.submit("01O", "Please review");
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/obligations/01O/submit`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ remarks: "Please review" });

    await obligationRecordsService.cancel("01O", "Duplicate");
    expect(fetchMock.mock.calls[2][0]).toBe(`${BASE}/obligations/01O/cancel`);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ reason: "Duplicate" });
  });

  it("uploads an attachment with its document type", async () => {
    fetchMock.mockResolvedValue(json({ data: { id: "01T", obligation_id: "01O" } }, 201));
    await obligationRecordsService.uploadAttachment("01O", new File(["x"], "pr.pdf", { type: "application/pdf" }), "purchase_request");
    const body = fetchMock.mock.calls[0][1].body as FormData;
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/obligations/01O/attachments`);
    expect(body.get("document_type")).toBe("purchase_request");
    expect(body.get("file")).toBeInstanceOf(File);
  });

  it("keeps 422 field errors keyed by item and 409 problem codes", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ status: 422, code: "validation_failed", detail: "The given data was invalid.", errors: { "items.0.unit_cost": ["The unit cost must be more than zero."], items: ["Too much."] } }, 422),
    );
    const invalid = await obligationRecordsService.update("01O", {}).catch(toPlainApiError);
    expect(invalid).toMatchObject({ status: 422, fieldErrors: { "items.0.unit_cost": "The unit cost must be more than zero.", items: "Too much." } });

    fetchMock.mockResolvedValueOnce(json({ status: 409, code: "no_active_approval_workflow", detail: "No active workflow." }, 409));
    const conflict = await obligationRecordsService.submit("01O").catch(toPlainApiError);
    expect(conflict).toMatchObject({ status: 409, problemCode: "no_active_approval_workflow", message: "No active workflow." });
  });

  it("reads the allotment summary and filters allotments by class id", async () => {
    fetchMock.mockImplementation(async () => json({ data: { fiscal_year_id: "01F", organization_id: null, totals: {}, by_allotment_class: [] } }));
    await allotmentRecordsService.summary({ fiscal_year_id: "01F", organization_id: 2 });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/allotments/summary?fiscal_year_id=01F&organization_id=2`);
    fetchMock.mockResolvedValue(json({ data: [], links: {}, meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 } }));
    await allotmentRecordsService.list({ fiscal_year_id: "01F", allotment_class_id: 4 });
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/allotments?fiscal_year_id=01F&allotment_class_id=4`);
  });

  it("keeps the demo obligations service off the backend", async () => {
    await obligationsService.getSummary({ fiscalYear: 2026 }).catch(() => undefined);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("obligation rules", () => {
  it("follows the integration guide's status table", () => {
    expect(obligationCan(record({ status: "draft" }))).toMatchObject({ edit: true, submit: true, delete: true, cancel: true, upload: true, removeAttachment: true });
    const submittedOnce = { id: "01R", status: "rejected" as const, submitted_at: "", completed_at: null, current_step: null };
    expect(obligationCan(record({ status: "draft", approval: submittedOnce }))).toMatchObject({ delete: false });
    expect(obligationCan(record({ status: "pending" }))).toMatchObject({ edit: false, submit: false, cancel: false, delete: false, upload: true, removeAttachment: false });
    expect(obligationCan(record({ status: "rejected" }))).toMatchObject({ edit: true, submit: true, cancel: true, delete: false });
    expect(obligationCan(record({ status: "obligated" }))).toMatchObject({ edit: false, cancel: false, upload: true });
    expect(obligationCan(record({ status: "cancelled" }))).toMatchObject({ edit: false, upload: false });
    expect(obligationCan(record({ status: "draft", fiscal_year: { id: "01F", year: 2026, name: "FY 2026", status: "closed" } }))).toMatchObject({ edit: false, delete: false });
  });

  it("sums by status and by month (pending and obligated only)", () => {
    const t = summarizeObligations([
      record({ id: "1", status: "obligated", total_amount: "100.00", obligation_date: "2026-01-10" }),
      record({ id: "2", status: "pending", total_amount: "50.50", obligation_date: "2026-01-20" }),
      record({ id: "3", status: "draft", total_amount: "10.00", obligation_date: "2026-02-01" }),
    ]);
    expect(t.amount).toBeCloseTo(160.5);
    expect(t.byStatus.obligated).toEqual({ count: 1, amount: 100 });
    expect(t.byMonth[0]).toEqual({ month: 0, obligated: 100, pending: 50.5, count: 2 });
    expect(t.byMonth[1].count).toBe(0);
  });
});
