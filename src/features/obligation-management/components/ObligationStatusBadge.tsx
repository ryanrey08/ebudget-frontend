import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { ObligationRecordStatus } from "../types/records";

const tones: Record<ObligationRecordStatus, BadgeTone> = {
  draft: "gray",
  pending: "blue",
  rejected: "amber",
  obligated: "green",
  cancelled: "red",
};

/** The backend's status_label on the status's colour. */
export function ObligationStatusBadge({ status, label }: { status: ObligationRecordStatus; label?: string }) {
  return <Badge tone={tones[status]}>{label ?? status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
}
