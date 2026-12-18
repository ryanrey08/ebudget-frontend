import { cn } from "@/lib/utils/cn";

export interface MobileCardField {
  label: string;
  value: React.ReactNode;
  /** Take the whole row instead of half of it (long text). */
  wide?: boolean;
}

/**
 * A table's rows as stacked cards, for phones: pair it with the table hidden
 * below the same breakpoint (the table `hidden md:block`, this `md:hidden`).
 */
export function MobileCardList<T>({
  rows,
  rowKey,
  title,
  badge,
  fields,
  onRowClick,
  className,
  label,
}: {
  rows: T[];
  rowKey: (row: T) => string | number;
  title: (row: T) => React.ReactNode;
  badge?: (row: T) => React.ReactNode;
  fields: (row: T) => MobileCardField[];
  onRowClick?: (row: T) => void;
  className?: string;
  label?: string;
}) {
  return (
    <ul aria-label={label} className={cn("divide-y divide-gray-100 md:hidden", className)}>
      {rows.map((row) => (
        <li
          key={rowKey(row)}
          onClick={onRowClick ? () => onRowClick(row) : undefined}
          className={cn("px-4 py-3", onRowClick && "cursor-pointer active:bg-gray-50")}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 font-medium break-words text-gray-900">{title(row)}</div>
            {badge && <div className="shrink-0">{badge(row)}</div>}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {fields(row).map((f) => (
              <div key={f.label} className={cn("min-w-0", f.wide && "col-span-2")}>
                <dt className="text-xs text-gray-500">{f.label}</dt>
                <dd className="break-words text-gray-900">{f.value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
