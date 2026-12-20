"use client";

import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { BackendRequired } from "@/components/backend/DataSourceNotice";
import { useCan } from "@/hooks/useCan";
import { ROUTES } from "@/lib/constants/routes";
import { useGetObligationRecordQuery } from "../services/obligationRecordsApi";
import { obligationCan } from "../types/records";
import { ObligationForm } from "./ObligationForm";

export function EditObligationView({ id }: { id: string }) {
  return (
    <BackendRequired>
      <EditObligation id={id} />
    </BackendRequired>
  );
}

function EditObligation({ id }: { id: string }) {
  const canManage = useCan("obligations.manage");
  const { data, isLoading, error, refetch } = useGetObligationRecordQuery(id);
  if (isLoading) return <Skeleton className="h-[640px] w-full rounded-xl" />;
  if (error || !data) {
    return (
      <>
        <PageHeader title="Edit Obligation" />
        <Card>
          <ErrorState error={error} onRetry={refetch} />
        </Card>
      </>
    );
  }
  if (!canManage || !obligationCan(data).edit) {
    return (
      <>
        <PageHeader title={`Edit ${data.obligation_no}`} />
        <Card>
          <EmptyState
            title="This obligation can't be edited"
            description={canManage ? "Only draft or rejected obligations of an open fiscal year can be changed." : "You need the obligations.manage permission."}
            action={
              <Link href={ROUTES.obligation(id)} className="text-sm font-medium text-blue-600 hover:underline">
                View the obligation
              </Link>
            }
          />
        </Card>
      </>
    );
  }
  return <ObligationForm key={data.id} existing={data} />;
}
