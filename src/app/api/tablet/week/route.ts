import { NextResponse } from "next/server"

import { hubAccess } from "@/lib/hub-access"
import { loadTablet } from "@/lib/tablet-data"

export const dynamic = "force-dynamic"

/** One week of the shifts calendar (?week=1 the next one, -1 the last), as /tablet/shifts shows it: for the calendar opened from the hub's tablet home. */
export async function GET(request: Request) {
  const access = await hubAccess(request)
  const week = Number(new URL(request.url).searchParams.get("week")) || 0
  return NextResponse.json(await loadTablet(week, Date.now(), access.trusted ? "members" : "public"), { headers: { "Cache-Control": "no-store" } })
}
