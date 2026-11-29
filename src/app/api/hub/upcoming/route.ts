import { NextResponse } from "next/server"

import { hubAccess } from "@/lib/hub-access"
import { loadHubUpcoming } from "@/lib/hub-today"

export const dynamic = "force-dynamic"

/** The next two weeks at the hub, with what still needs a steward. */
export async function GET(request: Request) {
  const access = await hubAccess(request)
  return NextResponse.json(await loadHubUpcoming({ trusted: access.trusted }), { headers: { "Cache-Control": "no-store" } })
}
