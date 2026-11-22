"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cloud,
  Cpu,
  FlaskConical,
  MemoryStick,
  ScrollText,
  Server,
} from "lucide-react";
import { ActivityList } from "@/components/activity/activity-list";
import { useDashboard } from "@/components/layout/dashboard-context";
import { TimeRangeSelect } from "@/components/monitoring/time-range-select";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { RefreshControl } from "@/components/ui/refresh-control";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { SourceBadge, SourceStatusNotice } from "@/components/ui/source-badge";
import { InstanceStateBadge } from "@/components/ui/status-badge";
import { useApi } from "@/lib/hooks/use-api";
import type { TimeRangeKey } from "@/lib/time-ranges";
import {
  CPU_ALERT_THRESHOLD,
  sourceSlug,
  type ActivityLogEntry,
  type DataSource,
  type FleetOverview,
  type InfrastructureSummary,
  type SourceStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { FleetCpuChart } from "./fleet-cpu-chart";

interface OverviewData {
  summary: InfrastructureSummary;
  recentActivity: ActivityLogEntry[];
}

const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
const pct = (v: number) => `${v.toFixed(1)}%`;

// ---------------------------------------------------------------------------
// Greeting: based on the browser's clock, so the server renders a neutral one.
// ---------------------------------------------------------------------------

const noSubscribe = () => () => {};
function greetingFor(hour: number) {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
function useGreeting() {
  return useSyncExternalStore(noSubscribe, () => greetingFor(new Date().getHours()), () => "Welcome back");
}

// ---------------------------------------------------------------------------
// Stat tiles
// ---------------------------------------------------------------------------

function TileLabel({ icon: Icon, children, iconClassName }: { icon: React.ElementType; children: React.ReactNode; iconClassName?: string }) {
  return (
    <p className="flex items-center gap-2 text-[13px] font-medium text-navy-500 dark:text-navy-400">
      <span className={cn("flex size-7 items-center justify-center rounded-lg bg-ocean-50 text-ocean-700 dark:bg-ocean-500/15 dark:text-ocean-400", iconClassName)}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      {children}
    </p>
  );
}

function TileValue({ value, unit }: { value: React.ReactNode; unit?: string }) {
  return (
    <p className="mt-3.5 text-3xl font-semibold leading-none tracking-tight tabular-nums text-navy-900 dark:text-navy-100">
      {value}
      {unit ? <span className="ml-0.5 text-base font-medium text-navy-500 dark:text-navy-400">{unit}</span> : null}
    </p>
  );
}

function InstancesTile({ summary }: { summary: InfrastructureSummary }) {
  return (
    <Link href="/instances" className="group">
      <div className="relative h-full overflow-hidden rounded-xl border border-ocean-400/30 bg-linear-135 from-ocean-800 to-navy-900 to-70% p-5 shadow-xs transition-shadow group-hover:shadow-md">
        <div
          className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-[radial-gradient(circle,rgba(110,172,218,0.35),transparent_65%)]"
          aria-hidden
        />
        <p className="relative flex items-center gap-2 text-[13px] font-medium text-navy-300">
          <span className="flex size-7 items-center justify-center rounded-lg bg-cream/15 text-cream">
            <Server className="size-3.5" aria-hidden />
          </span>
          Instances
        </p>
        <p className="relative mt-3.5 text-3xl font-semibold leading-none tracking-tight tabular-nums text-cream">{summary.total}</p>
        <ul className="relative mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-navy-300">
          <li className="flex items-center gap-1.5 text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
            {summary.running} running
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-navy-300" aria-hidden />
            {summary.stopped} stopped
          </li>
          {summary.transitional > 0 ? (
            <li className="flex items-center gap-1.5 text-amber-300">
              <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
              {summary.transitional} changing
            </li>
          ) : null}
        </ul>
      </div>
    </Link>
  );
}

function CpuTile({ fleet }: { fleet: FleetOverview | undefined }) {
  const latest = fleet?.cpu.latest ?? null;
  return (
    <Card className="p-5">
      <TileLabel icon={Cpu}>Avg CPU · fleet</TileLabel>
      {fleet ? (
        <>
          <TileValue value={latest !== null ? latest.toFixed(1) : "—"} unit={latest !== null ? "%" : undefined} />
          <p className="mt-3 text-xs text-navy-500 dark:text-navy-400">
            {fleet.cpu.peak
              ? `Peak ${pct(fleet.cpu.peak.v)} at ${timeFmt.format(new Date(fleet.cpu.peak.t))} · ${fleet.sampled} running`
              : fleet.running === 0
                ? "No running instances"
                : "No CPU datapoints yet"}
          </p>
        </>
      ) : (
        <TileSkeleton />
      )}
    </Card>
  );
}

function MemoryTile({ fleet }: { fleet: FleetOverview | undefined }) {
  const avg = fleet?.memory.average ?? null;
  return (
    <Card className="p-5">
      <TileLabel icon={MemoryStick}>Memory · CloudWatch Agent</TileLabel>
      {fleet ? (
        <>
          <TileValue value={avg !== null ? avg.toFixed(1) : "—"} unit={avg !== null ? "%" : undefined} />
          {avg !== null ? (
            <div className="mt-3.5">
              <div className="h-1.5 overflow-hidden rounded-full bg-navy-100 dark:bg-white/10" role="img" aria-label={`Average memory used ${pct(avg)}`}>
                <div className="h-full rounded-full bg-ocean-600 dark:bg-ocean-400" style={{ width: `${Math.min(100, avg)}%` }} />
              </div>
              <p className="mt-2 text-xs text-navy-500 dark:text-navy-400">
                {fleet.memory.reporting} of {fleet.sampled} running instance{fleet.sampled === 1 ? "" : "s"} reporting
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-navy-500 dark:text-navy-400">No instance is publishing mem_used_percent</p>
          )}
        </>
      ) : (
        <TileSkeleton />
      )}
    </Card>
  );
}

function AlertsTile({ fleet }: { fleet: FleetOverview | undefined }) {
  const first = fleet?.alerts[0];
  const count = fleet?.alerts.length ?? 0;
  return (
    <Card className="p-5">
      <TileLabel
        icon={count > 0 ? AlertTriangle : CheckCircle2}
        iconClassName={count > 0 ? "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"}
      >
        Active alerts
      </TileLabel>
      {fleet ? (
        <>
          <TileValue value={count} />
          {first ? (
            <p className="mt-3 flex min-w-0 items-center gap-2 text-xs text-navy-500 dark:text-navy-400">
              <Link
                href={`/instances/${sourceSlug(first.source)}/${first.instanceId}`}
                className="inline-flex min-w-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 hover:underline dark:bg-amber-500/15 dark:text-amber-300"
              >
                <AlertTriangle className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{first.name ?? first.instanceId}</span>
              </Link>
              <span className="shrink-0">{first.kind === "impaired" ? "Status check impaired" : `CPU ${pct(first.cpu ?? 0)}`}</span>
            </p>
          ) : (
            <p className="mt-3 text-xs text-navy-500 dark:text-navy-400">
              No impaired checks, no CPU ≥ {CPU_ALERT_THRESHOLD}%
            </p>
          )}
        </>
      ) : (
        <TileSkeleton />
      )}
    </Card>
  );
}

function TileSkeleton() {
  return (
    <>
      <Skeleton className="mt-3.5 h-7 w-20" />
      <Skeleton className="mt-3 h-3.5 w-40" />
    </>
  );
}

// ---------------------------------------------------------------------------
// Fleet CPU chart card
// ---------------------------------------------------------------------------

function FleetCpuCard({ fleet, range, onRangeChange }: { fleet: FleetOverview | undefined; range: TimeRangeKey; onRangeChange: (r: TimeRangeKey) => void }) {
  return (
    <Card className="flex min-h-80 flex-col lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-sm font-semibold text-navy-900 dark:text-navy-100">CPU utilization · fleet average</h2>
          <p className="mt-0.5 text-xs text-navy-500 dark:text-navy-400">
            AWS/EC2 · CPUUtilization
            {fleet ? ` · average of ${fleet.sampled} running instance${fleet.sampled === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        <TimeRangeSelect value={range} onChange={onRangeChange} />
      </div>
      <div className="flex flex-1 px-2 pt-3 pb-3">
        {!fleet ? (
          <Skeleton className="mx-3 h-full min-h-56 w-full rounded-lg" />
        ) : fleet.cpu.datapoints.length > 0 ? (
          <FleetCpuChart datapoints={fleet.cpu.datapoints} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <BarChart3 className="size-6 text-navy-300 dark:text-navy-600" aria-hidden />
            <p className="mt-2 text-sm font-medium text-navy-700 dark:text-navy-300">No data available</p>
            <p className="mt-1 max-w-xs text-xs text-navy-500 dark:text-navy-400">
              {fleet.running === 0 ? "There are no running instances in this region." : "CloudWatch returned no CPU datapoints for this period."}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Data sources
// ---------------------------------------------------------------------------

const SOURCE_INFO: Record<DataSource, { name: string; icon: React.ElementType; iconClassName: string }> = {
  AWS: { name: "Amazon Web Services", icon: Cloud, iconClassName: "bg-ocean-50 text-ocean-700 dark:bg-ocean-500/15 dark:text-ocean-400" },
  MOCK: { name: "Mock generator", icon: FlaskConical, iconClassName: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
};

function DataSourcesCard({ sources, region, fleet }: { sources: SourceStatus[]; region: string; fleet: FleetOverview | undefined }) {
  return (
    <Card className="pb-4">
      <div className="px-5 pt-4">
        <h2 className="text-sm font-semibold text-navy-900 dark:text-navy-100">Data sources</h2>
        <p className="mt-0.5 text-xs text-navy-500 dark:text-navy-400">Where the numbers come from</p>
      </div>
      <ul className="mt-3.5 space-y-2.5 px-5">
        {sources.map((s) => {
          const info = SOURCE_INFO[s.source];
          const Icon = info.icon;
          const stats = fleet?.sources.find((f) => f.source === s.source);
          return (
            <li key={s.source} className="rounded-lg border border-navy-200 bg-navy-50/60 p-3.5 dark:border-white/10 dark:bg-white/3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-navy-900 dark:text-navy-100">
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", info.iconClassName)}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="truncate">{info.name}</span>
                </span>
                {s.ok ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-current" aria-hidden />
                    {s.source === "AWS" ? "Connected" : "Active"}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                    <AlertTriangle className="size-3" aria-hidden />
                    Unavailable
                  </span>
                )}
              </div>
              {s.ok ? (
                <dl className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <dt className="text-[11px] text-navy-500 dark:text-navy-400">Instances</dt>
                    <dd className="mt-0.5 text-sm font-medium tabular-nums text-navy-900 dark:text-navy-100">{s.instanceCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-navy-500 dark:text-navy-400">Region</dt>
                    <dd className="mt-0.5 truncate font-mono text-xs font-medium text-navy-900 dark:text-navy-100">{region}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-navy-500 dark:text-navy-400">Agent</dt>
                    <dd className="mt-0.5 text-sm font-medium tabular-nums text-navy-900 dark:text-navy-100">
                      {stats && !stats.failed ? `${stats.memoryReporting} / ${stats.sampled}` : "—"}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-2 text-xs text-rose-700 dark:text-rose-300">{s.error?.message}</p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Instances table
// ---------------------------------------------------------------------------

function CpuCell({ cpu }: { cpu: number | null }) {
  if (cpu === null) return <span className="text-navy-400 dark:text-navy-500">—</span>;
  const high = cpu >= CPU_ALERT_THRESHOLD;
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-navy-100 dark:bg-white/10" aria-hidden>
        <div className={cn("h-full rounded-full", high ? "bg-amber-500 dark:bg-amber-400" : "bg-ocean-600 dark:bg-ocean-400")} style={{ width: `${Math.min(100, cpu)}%` }} />
      </div>
      <span className={cn("w-12 text-right font-mono text-xs font-medium tabular-nums", high ? "text-amber-700 dark:text-amber-300" : "text-navy-900 dark:text-navy-100")}>
        {high ? <AlertTriangle className="mr-0.5 inline size-3 -translate-y-px" aria-label="Above alert threshold" /> : null}
        {Math.round(cpu)}%
      </span>
    </div>
  );
}

function InstancesCard({ fleet }: { fleet: FleetOverview | undefined }) {
  return (
    <Card className="overflow-hidden lg:col-span-2">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-sm font-semibold text-navy-900 dark:text-navy-100">
          EC2 instances
          {fleet && fleet.totalInstances > fleet.instances.length ? (
            <span className="ml-2 text-xs font-normal text-navy-500 dark:text-navy-400">
              {fleet.instances.length} of {fleet.totalInstances}
            </span>
          ) : null}
        </h2>
        <Link href="/instances" className="inline-flex items-center gap-1 text-xs font-medium text-ocean-700 hover:text-ocean-800 dark:text-ocean-400 dark:hover:text-ocean-300">
          View all <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {!fleet ? (
        <div className="space-y-2 px-5 pb-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : fleet.instances.length === 0 ? (
        <EmptyState icon={Server} title="No instances" description="There are no non-terminated instances in this region." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-xl text-sm">
            <thead className="bg-navy-50 text-left text-xs text-navy-500 dark:bg-white/3 dark:text-navy-400">
              <tr className="border-y border-navy-100 dark:border-white/10">
                <th scope="col" className="px-5 py-2.5 font-medium">Name</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Type</th>
                <th scope="col" className="px-5 py-2.5 font-medium">State</th>
                <th scope="col" className="px-5 py-2.5 font-medium">CPU</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100 dark:divide-white/10">
              {fleet.instances.map((i) => (
                <tr key={`${i.source}:${i.instanceId}`} className="hover:bg-navy-50/70 dark:hover:bg-white/3">
                  <td className="px-5 py-2.5">
                    <Link href={`/instances/${sourceSlug(i.source)}/${i.instanceId}`} className="block font-medium text-navy-900 hover:text-ocean-700 dark:text-navy-100 dark:hover:text-ocean-400">
                      {i.name ?? "(no name)"}
                    </Link>
                    <span className="font-mono text-xs text-navy-500 dark:text-navy-400">{i.instanceId}</span>
                  </td>
                  <td className="px-5 py-2.5">
                    <span className="block font-mono text-xs text-navy-800 dark:text-navy-200">{i.instanceType}</span>
                    <span className="font-mono text-xs text-navy-500 dark:text-navy-400">{i.availabilityZone ?? "—"}</span>
                  </td>
                  <td className="px-5 py-2.5">
                    <InstanceStateBadge state={i.state} />
                  </td>
                  <td className="px-5 py-2.5">
                    <CpuCell cpu={i.cpu} />
                  </td>
                  <td className="px-5 py-2.5">
                    <SourceBadge source={i.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export function OverviewView() {
  const { user, refreshIntervalSec, defaultTimeRange } = useDashboard();
  const greeting = useGreeting();
  const [range, setRange] = useState<TimeRangeKey>(defaultTimeRange);

  const overview = useApi<OverviewData>("/api/overview", { refreshIntervalSec });
  const fleet = useApi<FleetOverview>(`/api/overview/fleet?range=${range}`, { refreshIntervalSec });

  const summary = overview.data?.summary;
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const sourceCount = summary?.sources.filter((s) => s.ok).length ?? 0;

  return (
    <>
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={
          summary
            ? `${summary.total} instance${summary.total === 1 ? "" : "s"} across ${sourceCount} source${sourceCount === 1 ? "" : "s"} in ${summary.region}`
            : "Health of the EC2 fleet in the selected region, across all data sources."
        }
        actions={
          <RefreshControl
            lastUpdated={overview.lastUpdated}
            isRefreshing={overview.isRefreshing || fleet.isRefreshing}
            onRefresh={() => {
              overview.refetch();
              fleet.refetch();
            }}
            refreshIntervalSec={refreshIntervalSec}
          />
        }
      />

      {overview.isLoading ? <OverviewSkeleton /> : null}
      {overview.error ? (
        <Card>
          <ErrorState message={overview.error.message} onRetry={overview.refetch} />
        </Card>
      ) : null}

      {overview.data ? (
        <div className="space-y-5">
          <SourceStatusNotice sources={overview.data.summary.sources} />
          {fleet.error ? (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                <span className="font-semibold">Fleet metrics unavailable.</span> {fleet.error.message}
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <InstancesTile summary={overview.data.summary} />
            <CpuTile fleet={fleet.data} />
            <MemoryTile fleet={fleet.data} />
            <AlertsTile fleet={fleet.data} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <FleetCpuCard fleet={fleet.data} range={range} onRangeChange={setRange} />
            <DataSourcesCard sources={overview.data.summary.sources} region={overview.data.summary.region} fleet={fleet.data} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <InstancesCard fleet={fleet.data} />
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <h2 className="text-sm font-semibold text-navy-900 dark:text-navy-100">Recent activity</h2>
                <Link href="/activity" className="inline-flex items-center gap-1 text-xs font-medium text-ocean-700 hover:text-ocean-800 dark:text-ocean-400 dark:hover:text-ocean-300">
                  View all <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
              {overview.data.recentActivity.length === 0 ? (
                <EmptyState icon={ScrollText} title="No activity yet" />
              ) : (
                <div className="border-t border-navy-100 dark:border-white/10">
                  <ActivityList items={overview.data.recentActivity} />
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </>
  );
}
