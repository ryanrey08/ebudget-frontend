import { useMemo } from "react";
import { pesos } from "@/types/backend";
import type { AllotmentRecord } from "@/features/allotments/types/records";
import { useGetObligationRecordTotalsQuery } from "../services/obligationRecordsApi";
import { holdsMoney, obligationAmount } from "./summary";

export interface ObligationBalance {
  /** Released money of the allotment, or of the tranche when one is charged. */
  released: number;
  /** Pending and obligated obligations on it, other than the one being edited. */
  held: number;
  /** What this obligation can still take; the server checks it again on submit. */
  available: number;
  loading: boolean;
}

/**
 * The unobligated released balance an obligation can charge, worked out from
 * the allotment's released tranches and the obligations that hold money on it
 * (GET /obligations?allotment_id=…). On a tranche it must fit both the
 * tranche and the allotment as a whole.
 */
export function useObligationBalance(allotment: AllotmentRecord | undefined, releaseId: string | null | undefined, exceptId?: string): ObligationBalance {
  const others = useGetObligationRecordTotalsQuery({ allotment_id: allotment?.id }, { skip: !allotment });
  return useMemo(() => {
    const releases = (allotment?.releases ?? []).filter((r) => r.status === "released");
    const allotmentReleased = allotment?.released_amount !== undefined ? pesos(allotment.released_amount) : releases.reduce((s, r) => s + pesos(r.amount), 0);
    const holding = (others.data?.records ?? []).filter((o) => o.id !== exceptId && holdsMoney(o));
    const heldOnAllotment = holding.reduce((s, o) => s + obligationAmount(o), 0);
    const tranche = releaseId ? releases.find((r) => r.id === releaseId) : undefined;
    if (!tranche) {
      return { released: allotmentReleased, held: heldOnAllotment, available: allotmentReleased - heldOnAllotment, loading: others.isFetching && !others.currentData };
    }
    const heldOnTranche = holding.filter((o) => o.allotment_release_id === tranche.id).reduce((s, o) => s + obligationAmount(o), 0);
    return {
      released: pesos(tranche.amount),
      held: heldOnTranche,
      available: Math.min(pesos(tranche.amount) - heldOnTranche, allotmentReleased - heldOnAllotment),
      loading: others.isFetching && !others.currentData,
    };
  }, [allotment, releaseId, exceptId, others.data, others.isFetching, others.currentData]);
}
