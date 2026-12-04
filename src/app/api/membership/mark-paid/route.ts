import { NextResponse } from "next/server"

import { auth } from "@/auth"
import { isSteward } from "@/lib/admin-check"
import { getApplication, onboardPaid } from "@/lib/membership-applications-store"

export const dynamic = "force-dynamic"

/**
 * A steward saw the payment arrive (a transfer without the right message,
 * cash, …): mark the application paid. The applicant gets the onboarding
 * email, as after a card payment, and becomes a member.
 */
export async function POST(request: Request) {
  if (!(await isSteward())) return NextResponse.json({ error: "Stewards only" }, { status: 403 })
  const { id } = ((await request.json().catch(() => ({}))) ?? {}) as { id?: unknown }
  if (typeof id !== "string" || !/^[\w-]{6,40}$/.test(id)) return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  const session = await auth()
  try {
    const a = await getApplication(id)
    if (!a) return NextResponse.json({ error: "No such application" }, { status: 404 })
    if (a.status === "member") return NextResponse.json({ ok: true, status: "member", already: true })
    await onboardPaid(id, { via: "marked", by: session?.user?.name || "a steward" })
    return NextResponse.json({ ok: true, status: "member" })
  } catch (error) {
    console.error("[membership] marking as paid failed:", error)
    return NextResponse.json({ error: "Could not send the onboarding email, please try again" }, { status: 502 })
  }
}
