import { NextResponse } from "next/server"

import { recordLoginLink } from "@/lib/discord-links"
import { isEmail } from "@/lib/membership-application"
import { memberIdForEmail } from "@/lib/membership"
import { isOperator } from "@/lib/operator"
import { normalizeEmail } from "@/lib/partner-email"
import { linkAccounts } from "@/lib/token-bot"

export const dynamic = "force-dynamic"

/**
 * An operator says this email address is this Discord member's, as when the
 * member confirms it with a code (/api/members/email): the bot keeps it for
 * their invoices and puts their Discord account on the Odoo contact with that
 * address, and the site records the link (lib/discord-links.ts).
 * POST { discordId, username, displayName?, email }. Only from the server
 * itself (AUTH_SECRET header). Answers no address.
 */
export async function POST(request: Request) {
  if (!isOperator(request)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = ((await request.json().catch(() => ({}))) ?? {}) as { discordId?: unknown; username?: unknown; displayName?: unknown; email?: unknown }
  const discordId = typeof body.discordId === "string" && /^\d{5,25}$/.test(body.discordId) ? body.discordId : ""
  const email = typeof body.email === "string" ? normalizeEmail(body.email) : ""
  if (!discordId || !isEmail(email)) return NextResponse.json({ error: "discordId and email are required" }, { status: 400 })
  const bot = await linkAccounts({
    discordId,
    username: typeof body.username === "string" ? body.username : "",
    displayName: typeof body.displayName === "string" ? body.displayName : null,
    email,
  }).catch(() => false)
  const site = await recordLoginLink(discordId, memberIdForEmail(email), new Date(), "email")
  return NextResponse.json({ bot, site })
}
