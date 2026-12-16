"use client";

import { useEffect } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FormAlert } from "@/components/forms/FormAlert";
import { useNotify } from "@/hooks/useNotify";
import { getErrorMessage } from "@/lib/api/error-handler";
import { formatNumber } from "@/lib/utils/format";
import { useAutoLinkAppropriationAccountsMutation } from "../../services/revisedCoaApi";
import type { AutoLinkInput } from "../../types/revisedCoa";

type Scope = Omit<AutoLinkInput, "apply">;

/**
 * Links unlinked appropriation lines to the Revised COA account of their UACS
 * object's code, only where code and title both match. Opens with a dry run
 * (nothing saved) and links only when confirmed. Lines in a closed fiscal
 * year, and lines without an exact match, are left as they are and listed.
 */
export function AutoLinkAccountsModal({ open, scope, onClose, title = "Link Revised COA accounts" }: { open: boolean; scope: Scope; onClose: () => void; title?: string }) {
  const notify = useNotify();
  const [preview, previewState] = useAutoLinkAppropriationAccountsMutation();
  const [apply, applyState] = useAutoLinkAppropriationAccountsMutation();
  const scopeKey = JSON.stringify(scope);

  useEffect(() => {
    if (!open) return;
    applyState.reset();
    void preview({ ...JSON.parse(scopeKey), apply: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rerun only when opened or the scope changes
  }, [open, scopeKey]);

  const report = applyState.data ?? previewState.data;
  const error = applyState.error ?? previewState.error;
  const applied = !!applyState.data;
  const linkable = previewState.data?.linked ?? 0;

  const confirm = async () => {
    try {
      const done = await apply({ ...scope, apply: true }).unwrap();
      notify("success", "Revised COA accounts linked", `${formatNumber(done.linked)} line${done.linked === 1 ? "" : "s"} linked.`);
    } catch {
      /* shown below */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="Each unlinked line gets the Revised COA account with its UACS object's code, only when the account title matches the UACS object's description."
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {applied ? "Close" : "Cancel"}
          </Button>
          {!applied && (
            <Button onClick={confirm} loading={applyState.isLoading} disabled={!linkable || previewState.isLoading}>
              Link {formatNumber(linkable)} line{linkable === 1 ? "" : "s"}
            </Button>
          )}
        </>
      }
    >
      {error && <FormAlert>{getErrorMessage(error)}</FormAlert>}
      {previewState.isLoading && <p className="text-sm text-gray-500">Checking the lines against the Revised Chart of Accounts…</p>}
      {report && (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat label="Unlinked lines checked" value={report.checked} />
            <Stat label={applied ? "Linked" : "Can be linked"} value={report.linked} tone="green" />
            <Stat label="No exact match" value={report.unmatched} tone={report.unmatched ? "amber" : undefined} />
            <Stat label="Closed fiscal year" value={report.skipped_closed} />
          </dl>
          {report.lines.length > 0 && (
            <div className="max-h-80 overflow-auto rounded-lg border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-gray-50 text-gray-600">
                  <tr>
                    <th className="px-3 py-2">Line</th>
                    <th className="px-3 py-2">UACS code</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Revised COA account</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {report.lines.map((l) => (
                    <tr key={l.appropriation_id}>
                      <td className="px-3 py-2 font-medium whitespace-nowrap text-gray-900">{l.appropriation_no}</td>
                      <td className="px-3 py-2 tabular-nums">{l.uacs_code}</td>
                      <td className="px-3 py-2">
                        <Badge tone={l.matched ? (l.fiscal_year_open ? "green" : "gray") : "amber"}>{l.matched && !l.fiscal_year_open ? "Closed year" : l.status_label}</Badge>
                        {l.message && <span className="mt-1 block text-gray-500">{l.message}</span>}
                      </td>
                      <td className="px-3 py-2">{l.rca_account ? `${l.rca_account.uacs_code ?? l.rca_account.code} · ${l.rca_account.name}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.truncated && <p className="text-xs text-gray-500">Only the first 500 lines are listed.</p>}
          {report.checked === 0 && <p className="text-sm text-gray-600">Every line here is already linked.</p>}
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "green" | "amber" }) {
  return (
    <div className="rounded-lg border border-gray-200 px-3 py-2">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className={tone === "green" ? "text-lg font-semibold text-green-700" : tone === "amber" ? "text-lg font-semibold text-amber-700" : "text-lg font-semibold text-gray-900"}>{formatNumber(value)}</dd>
    </div>
  );
}
