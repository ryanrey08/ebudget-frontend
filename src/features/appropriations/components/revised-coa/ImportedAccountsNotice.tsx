"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormAlert } from "@/components/forms/FormAlert";
import { formatNumber } from "@/lib/utils/format";
import { useAppDispatch } from "@/store/hooks";
import { revisedCoaApi, useGetImportUnlinkedQuery } from "../../services/revisedCoaApi";

const POLL_MS = 2000;
const MAX_CHECKS = 10;

/**
 * How many of an import's lines got their Revised COA account. The backend
 * links exact matches in a job of its own right after the import, so this
 * checks again for a few seconds while some can still be linked.
 */
export function ImportedAccountsNotice({ importId, imported, onReview }: { importId: string; imported: number; onReview: () => void }) {
  const dispatch = useAppDispatch();
  const [checks, setChecks] = useState(0);
  const query = useGetImportUnlinkedQuery(importId);
  const report = query.data;
  const pending = !!report && report.linked > 0 && checks < MAX_CHECKS;
  const { refetch } = query;

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setChecks((n) => n + 1);
      void refetch();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, checks, refetch]);

  // The list's links and the "Linked to Revised COA" total were read before the job ran.
  const settled = !!report && !pending;
  useEffect(() => {
    if (settled) dispatch(revisedCoaApi.util.invalidateTags([{ type: "AppropriationLine", id: "LIST" }]));
  }, [settled, dispatch]);

  if (query.error && !report) return <FormAlert tone="info">The lines were saved. Their Revised COA accounts couldn&apos;t be checked; you can link them from the Appropriations page.</FormAlert>;
  if (!report || pending) return <p className="text-sm text-gray-500">Linking the lines to their Revised COA accounts…</p>;

  const linked = Math.max(imported - report.checked, 0);
  return (
    <FormAlert tone={report.checked ? "info" : "success"}>
      {formatNumber(linked)} of {formatNumber(imported)} lines are linked to their Revised COA account.
      {report.checked > 0 && (
        <span className="mt-2 block">
          <Button variant="outline" size="sm" onClick={onReview}>
            Review the {formatNumber(report.checked)} without an account
          </Button>
        </span>
      )}
    </FormAlert>
  );
}
