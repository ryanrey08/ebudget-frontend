import { describe, expect, it } from "vitest";
import { cellsForSubmit, formatAmountCell, normalizeFiscalYearCell } from "@/features/appropriations/gaa/cells";

describe("GAA upload cells (smoke test 12/12/2026)", () => {
  it("shows amounts with thousands separators and 2 decimals", () => {
    expect(formatAmountCell("20000000")).toBe("20,000,000.00");
    expect(formatAmountCell("500000.5")).toBe("500,000.50");
    expect(formatAmountCell("1,234.56")).toBe("1,234.56");
    expect(formatAmountCell("")).toBe("");
  });

  it("leaves amounts it cannot read as typed, so the error stays readable", () => {
    expect(formatAmountCell("abc")).toBe("abc");
    expect(formatAmountCell("10.555")).toBe("10.555");
  });

  it("accepts the master data's FY YYYY spelling", () => {
    expect(normalizeFiscalYearCell("FY 2027")).toBe("2027");
    expect(normalizeFiscalYearCell("fy2027")).toBe("2027");
    expect(normalizeFiscalYearCell("2027")).toBe("2027");
    expect(normalizeFiscalYearCell("FY 27")).toBe("FY 27");
    expect(normalizeFiscalYearCell(null)).toBeNull();
    expect(cellsForSubmit({ fiscal_year: "FY 2026", amount: "1,000.00" })).toEqual({ fiscal_year: "2026", amount: "1,000.00" });
  });
});
