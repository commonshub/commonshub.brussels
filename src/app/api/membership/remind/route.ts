import { NextResponse } from "next/server"

import { auth } from "@/auth"
import { isSteward } from "@/lib/admin-check"
import { REMINDER_MESSAGE_MAX } from "@/lib/membership-application"
import { remindToPay } from "@/lib/membership-applications-store"

export const dynamic = "force-dynamic"

/**
 * POST { id, message, test? }: a steward reminds an accepted applicant to
 * pay, with their own message. With `test`, the email goes to the steward's
 * own address (from their Discord login) instead.
 */
export async function POST(request: Request) {
  if (!(await isSteward())) return NextResponse.json({ error: "Stewards only" }, { status: 403 })
  const body = ((await request.json().catch(() => ({}))) ?? {}) as { id?: unknown; message?: unknown; test?: unknown }
  if (typeof body.id !== "string" || !/^[\w-]{6,40}$/.test(body.id)) return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  const message = typeof body.message === "string" ? body.message : ""
  if (message.length > REMINDER_MESSAGE_MAX) return NextResponse.json({ error: `The message is too long (at most ${REMINDER_MESSAGE_MAX} characters)` }, { status: 400 })
  const user = (await auth())?.user
  const by = user?.name || "A steward"
  let test: { email: string; name: string } | undefined
  if (body.test) {
    if (!user?.email) return NextResponse.json({ error: "We don't know your email address: log in with Discord again." }, { status: 400 })
    test = { email: user.email, name: by }
  }
  try {
    const result = await remindToPay(body.id, { message, by, test })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ ok: true, test: !!test, remindedAt: result.remindedAt })
  } catch (error) {
    console.error("[membership] reminder failed:", error)
    return NextResponse.json({ error: "Could not send the email, please try again" }, { status: 502 })
  }
}
