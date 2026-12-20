type Cell = string | number | null | undefined;

/**
 * Text that starts with = + - @ (or a tab / carriage return) is run as a
 * formula by Excel and LibreOffice when the CSV is opened (CSV injection), so
 * it is prefixed with an apostrophe. Numbers, including negative ones such as
 * "-1500.00", are left as they are.
 */
function neutralizeFormula(value: string): string {
  if (!/^[=+\-@\t\r]/.test(value)) return value;
  if (/^[+-]?\d+(\.\d+)?$/.test(value)) return value;
  return `'${value}`;
}

function escape(cell: Cell): string {
  const value = cell == null ? "" : typeof cell === "number" ? String(cell) : neutralizeFormula(String(cell));
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(headers: string[], rows: Cell[][]): string {
  return [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
}

/** Triggers a browser download of the given CSV text. */
export function downloadCsv(fileName: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.endsWith(".csv") ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
