"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { DonutChart } from "@/components/charts/DonutChart";
import { REGISTRY_STYLE } from "@/features/appropriations/lines/summary";
import type { AllotmentClassSummary } from "@/features/allotments/types/records";
import { formatCompactCurrency, formatCompactNumber, formatCurrency, formatPercent, safeRatio } from "@/lib/utils/format";
import { pesos } from "@/types/backend";
import type { ObligationTotals } from "../records/summary";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface TooltipPayload {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
}

function MonthTooltip({ active, payload, label }: { active?: boolean; payload?: readonly TooltipPayload[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-gray-900">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-gray-600">
          <span className="size-2 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
          {p.name}: <span className="font-medium text-gray-900">{p.dataKey === "count" ? p.value : formatCurrency(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * Obligations by month (from the year's obligations: pending and obligated,
 * by obligation date) and by allotment class (GET /allotments/summary).
 */
export function ObligationCharts({ totals, byClass, loading }: { totals?: ObligationTotals; byClass?: AllotmentClassSummary[]; loading: boolean }) {
  const classes = (byClass ?? []).map((c) => ({ ...c, amount: pesos(c.obligated_amount) + pesos(c.pending_obligation_amount) }));
  const total = classes.reduce((s, c) => s + c.amount, 0);
  const monthly = (totals?.byMonth ?? []).map((m) => ({ ...m, month: MONTHS[m.month] }));
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card className="min-w-0">
        <CardHeader title="Obligations by Month" description="Pending and obligated, by obligation date." />
        <CardBody>
          {loading || !totals ? (
            <Skeleton className="h-[250px] w-full" />
          ) : (
            <>
              <ResponsiveContainer width="100%" height={230}>
                <ComposedChart data={monthly} margin={{ top: 8, right: 0, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#eef0f3" />
                  <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: "#e5e7eb" }} tick={{ fill: "#4b5563", fontSize: 12 }} />
                  <YAxis yAxisId="amt" tickFormatter={(v: number) => formatCompactNumber(v)} tickLine={false} axisLine={false} tick={{ fill: "#4b5563", fontSize: 12 }} width={52} />
                  <YAxis yAxisId="count" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#9ca3af", fontSize: 11 }} width={28} />
                  <Tooltip content={<MonthTooltip />} cursor={{ fill: "rgba(17,24,39,0.04)" }} />
                  <Bar yAxisId="amt" dataKey="obligated" name="Obligated" fill="#3cb455" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Bar yAxisId="amt" dataKey="pending" name="Pending Approval" fill="#2f7cf6" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Line yAxisId="count" dataKey="count" name="No. of Obligations" stroke="#ec2027" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
              <ChartLegend
                series={[
                  { key: "obligated", label: "Obligated", color: "#3cb455" },
                  { key: "pending", label: "Pending Approval", color: "#2f7cf6" },
                  { key: "count", label: "No. of Obligations", color: "#ec2027" },
                ]}
              />
            </>
          )}
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardHeader title="Obligations by Allotment Class" description="Pending and obligated." />
        <CardBody>
          {loading || !byClass ? (
            <Skeleton className="h-[250px] w-full" />
          ) : !total ? (
            <p className="py-10 text-center text-sm text-gray-500">No pending or obligated obligations this year.</p>
          ) : (
            <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <DonutChart
                height={240}
                data={classes.map((c) => ({ name: c.registry_code, value: c.amount, color: REGISTRY_STYLE[c.registry_code]?.color ?? "#64748b" }))}
                centerValue={formatCompactCurrency(total)}
                centerLabel="Total Obligations"
              />
              <ul className="space-y-4">
                {classes.map((c) => (
                  <li key={c.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 text-sm">
                    <span className="size-3 rounded-full" style={{ backgroundColor: REGISTRY_STYLE[c.registry_code]?.color ?? "#64748b" }} aria-hidden />
                    <span className="font-medium text-gray-800" title={c.description}>
                      {c.registry_code}
                    </span>
                    <span className="text-gray-600 tabular-nums">{formatPercent(safeRatio(c.amount, total), 1)}</span>
                    <span className="col-start-2 col-end-4 text-gray-900 tabular-nums">{formatCurrency(c.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
