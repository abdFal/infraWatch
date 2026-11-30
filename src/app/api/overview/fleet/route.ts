import { NextResponse } from "next/server";
import { searchParamsObject, withApi } from "@/lib/api/route-helpers";
import { getFleetOverview } from "@/lib/monitoring-service";
import { metricsQuerySchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

/** GET /api/overview/fleet?range=3h : fleet CPU/memory averages, per-instance CPU and alerts. */
export const GET = withApi(async (request) => {
  const { range } = metricsQuerySchema.parse(searchParamsObject(request));
  return NextResponse.json({ data: await getFleetOverview(range) });
});
