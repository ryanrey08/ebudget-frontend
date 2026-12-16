import type { GaaCells } from "../types/lines";

/**
 * How GAA upload cells are shown and sent back. The backend reads the cells
 * as typed (it drops thousands separators from amounts), so these only make
 * them easier to read and accept the spellings people copy from the app.
 */

const AMOUNT_PATTERN = /^-?\d+(\.\d+)?$/;
const amountFormat = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "20000000" → "20,000,000.00". Text that isn't a plain number is left as typed, so its error stays readable. */
export function formatAmountCell(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  const plain = text.replace(/[,\s]/g, "");
  if (!AMOUNT_PATTERN.test(plain)) return text;
  // More than 2 decimals is an error the backend reports: show those as typed.
  const decimals = plain.split(".")[1];
  if (decimals && decimals.length > 2) return text;
  return amountFormat.format(Number(plain));
}

/** "FY 2027", "FY2027" or "fy 2027" → "2027", the master data's fiscal year name as the template's year. */
export function normalizeFiscalYearCell(value: string | null | undefined): string | null {
  if (value == null) return null;
  const m = /^\s*fy\s*[-–]?\s*(\d{4})\s*$/i.exec(value);
  return m ? m[1] : value;
}

/** The cells as sent back to the backend. */
export function cellsForSubmit(cells: GaaCells): GaaCells {
  return { ...cells, fiscal_year: normalizeFiscalYearCell(cells.fiscal_year) };
}
