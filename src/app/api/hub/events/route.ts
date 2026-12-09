import { NextResponse } from "next/server"

import { listEvents } from "@/lib/hub-tasklist"

export const dynamic = "force-dynamic"

/**
 * The todo list's events as the site last read them from the relays: a device's first copy, in one
 * request (it then follows the relays itself). Public: the list is, to anyone with its id.
 */
export async function GET() {
  try {
    return NextResponse.json({ events: await listEvents() }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[hub] events:", error)
    return NextResponse.json({ events: [] }, { status: 502 })
  }
}
