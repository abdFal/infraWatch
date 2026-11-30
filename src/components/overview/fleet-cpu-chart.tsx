"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CPU_ALERT_THRESHOLD, type MetricDatapoint } from "@/lib/types";

// One series (fleet average), so the card title names it and no legend is needed.
// Colours are CSS variables from globals.css and follow the light/dark theme.
const SERIES_COLOR = "var(--chart-series)";
const ALERT_COLOR = "var(--chart-alert)";
const FILL_ID = "fleet-cpu-fill";

const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

interface Point {
  ts: number;
  v: number;
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-lg border border-navy-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-white/15 dark:bg-navy-900">
      <p className="text-navy-500 dark:text-navy-400">{timeFmt.format(new Date(point.ts))}</p>
      <p className="mt-1 flex items-center gap-2 text-navy-700 dark:text-navy-300">
        <span className="size-2 rounded-xs" style={{ background: SERIES_COLOR }} aria-hidden />
        Avg CPU
        <span className="ml-3 font-mono font-semibold tabular-nums text-navy-900 dark:text-navy-100">{point.v.toFixed(1)}%</span>
      </p>
    </div>
  );
}

/** Fleet-average CPU on a fixed 0–100% axis, with the alert threshold as a dashed line. */
export function FleetCpuChart({ datapoints }: { datapoints: MetricDatapoint[] }) {
  const points: Point[] = datapoints.map((d) => ({ ts: new Date(d.t).getTime(), v: d.v }));
  const latest = points.at(-1);

  return (
    <div
      className="h-full min-h-56 w-full"
      role="img"
      aria-label={`Fleet average CPU line chart${latest ? `, latest ${latest.v.toFixed(1)}%` : ""}. Alarm threshold ${CPU_ALERT_THRESHOLD}%.`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={FILL_ID} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: SERIES_COLOR, stopOpacity: 0.3 }} />
              <stop offset="100%" style={{ stopColor: SERIES_COLOR, stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
          <XAxis
            dataKey="ts"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(ts: number) => timeFmt.format(new Date(ts))}
            tick={{ fontSize: 11, fill: "var(--chart-axis)" }}
            axisLine={false}
            tickLine={false}
            minTickGap={48}
          />
          <YAxis
            width={44}
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v: number) => `${v}%`}
            tick={{ fontSize: 11, fill: "var(--chart-axis)" }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine
            y={CPU_ALERT_THRESHOLD}
            stroke={ALERT_COLOR}
            strokeDasharray="4 4"
            strokeOpacity={0.8}
            label={{ value: `Alarm ≥ ${CPU_ALERT_THRESHOLD}%`, position: "insideTopRight", fill: ALERT_COLOR, fontSize: 11, fontWeight: 500 }}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--chart-cursor)", strokeWidth: 1, strokeDasharray: "3 3" }} isAnimationActive={false} />
          <Area
            type="monotone"
            dataKey="v"
            stroke={SERIES_COLOR}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#${FILL_ID})`}
            dot={false}
            activeDot={{ r: 4.5, stroke: "var(--chart-surface)", strokeWidth: 2, fill: SERIES_COLOR }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
