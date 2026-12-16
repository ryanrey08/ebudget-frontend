"use client";

import { useEffect, useMemo } from "react";
import { BookOpenCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FormAlert } from "@/components/forms/FormAlert";
import { getErrorMessage } from "@/lib/api/error-handler";
import { formatNumber } from "@/lib/utils/format";
import { useCheckGaaAccountsMutation, useGetRevisedCoaStatusQuery } from "../../services/revisedCoaApi";

export interface GaaCheckLine {
  row: number;
  uacs_object_code: string | null;
  uacs_object_description: string | null;
}

/**
 * Column D (UACS Object Code) of the rows to import, matched against the
 * Revised Chart of Accounts. Informational: it never blocks the import, which
 * keeps its own UACS-object validation. Lines whose code matches exactly are
 * linked by the backend once imported; the rest are listed here with the reason
 * and, when column E is another account's title, the codes that carry it. Those
 * are for the user to choose from: nothing is linked by title.
 */
export function GaaAccountCheckPanel({ lines }: { lines: GaaCheckLine[] }) {
  const coa = useGetRevisedCoaStatusQuery();
  const [check, state] = useCheckGaaAccountsMutation();
  const key = useMemo(() => JSON.stringify(lines), [lines]);
  const available = !!coa.data?.available;

  useEffect(() => {
    if (!available || !lines.length) return;
    void check(JSON.parse(key));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rerun when the rows' codes change
  }, [available, key]);

  if (coa.isLoading || !coa.data) return null;
  if (!available) {
    return (
      <FormAlert tone="info">
        Revised COA account check skipped: the Revised Chart of Accounts {coa.data.shared ? "hasn't been copied to eBudget yet" : "isn't shared with eBudget yet"}. The import works as before; lines
        can be linked to accounts later.
      </FormAlert>
    );
  }

  const report = state.data;
  const unmatched = report?.data.filter((l) => !l.match?.matched) ?? [];
  const described = report?.data.filter((l) => l.match?.matched && l.description_matches === false) ?? [];

  return (
    <Card>
      <CardHeader
        title="Revised COA account check"
        description="Column D matched to the Revised Chart of Accounts by UACS code. Matching rows are linked to their account when imported. This doesn't block the import: the other rows are imported without an account."
        action={
          <Button variant="outline" size="sm" onClick={() => check(lines)} loading={state.isLoading}>
            Check again
          </Button>
        }
      />
      <CardBody className="space-y-3">
        {state.error && <FormAlert>{getErrorMessage(state.error)}</FormAlert>}
        {state.isLoading && !report && <p className="text-sm text-gray-500">Checking {formatNumber(lines.length)} rows…</p>}
        {report && (
          <>
            <p className="flex items-center gap-2 text-sm text-gray-700">
              <BookOpenCheck className="size-4 text-gray-400" aria-hidden />
              {formatNumber(report.summary.matched - described.length)} of {formatNumber(report.summary.lines)} rows match a Revised COA account exactly.
              {described.length > 0 && ` ${formatNumber(described.length)} ${described.length === 1 ? "has" : "have"} a matching code but a different description.`}
              {report.summary.title_ambiguous > 0 && ` ${formatNumber(report.summary.title_ambiguous)} ${report.summary.title_ambiguous === 1 ? "has" : "have"} a description that fits more than one account.`}
            </p>
            {(unmatched.length > 0 || described.length > 0) && (
              <div className="max-h-72 overflow-auto rounded-lg border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-gray-50 text-gray-600">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">D UACS Object Code</th>
                      <th className="px-3 py-2">Result</th>
                      <th className="px-3 py-2">Revised COA account</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {[...unmatched, ...described].map((l) => (
                      <tr key={l.row}>
                        <td className="px-3 py-2 font-medium text-gray-900">{l.row}</td>
                        <td className="px-3 py-2 tabular-nums">{l.uacs_object_code ?? "—"}</td>
                        <td className="px-3 py-2">
                          {l.match?.matched ? (
                            <>
                              <Badge tone="amber">Description differs</Badge>
                              <span className="mt-1 block text-gray-500">Column E is “{l.uacs_object_description}”.</span>
                            </>
                          ) : (
                            <>
                              <Badge tone={l.match ? "amber" : "gray"}>{l.match?.status_label ?? "No code"}</Badge>
                              {l.match?.message && <span className="mt-1 block text-gray-500">{l.match.message}</span>}
                            </>
                          )}
                          {l.title_matches.length > 0 && (
                            <span className="mt-1 block text-gray-600">
                              {l.title_ambiguous ? "Several accounts have the title in column E; check which one is meant: " : "Column E is the title of "}
                              {l.title_matches.map((a) => `${a.uacs_code ?? a.code} · ${a.name}`).join("; ")}.
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">{l.match?.rca_account ? `${l.match.rca_account.uacs_code ?? l.match.rca_account.code} · ${l.match.rca_account.name}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
