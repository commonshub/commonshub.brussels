import { NextResponse } from "next/server"

import { hubAccess } from "@/lib/hub-access"
import { loadHubToday } from "@/lib/hub-today"

export const dynamic = "force-dynamic"

/** "Today at the Commons Hub" (lib/hub-today.ts): the tablet and /today poll it. Names only for the paired tablet or a member. */
export async function GET(request: Request) {
  const access = await hubAccess(request)
  return NextResponse.json(await loadHubToday({ trusted: access.trusted, me: access.me }), { headers: { "Cache-Control": "no-store" } })
}
