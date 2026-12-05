import { NextResponse } from "next/server"

import settings from "@/settings/settings.json"
import { findGuildMembers, isDiscordConfigured } from "@/lib/discord"

export const dynamic = "force-dynamic"

/**
 * Name autocomplete on the community tablet: members of the community's
 * Discord whose username or name contains what was typed ("Leen" finds
 * sunnyleen; names are public on /community already). A dozen at most.
 */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 50)
  if (!q || q.includes("@")) return NextResponse.json({ members: [] })
  if (!isDiscordConfigured()) return NextResponse.json({ error: "Discord is not available right now" }, { status: 503 })
  try {
    const members = await findGuildMembers(settings.discord.guildId, q, 12)
    return NextResponse.json({ members: members.map(({ id, username, displayName, avatar }) => ({ id, username, displayName, avatar })) })
  } catch (error) {
    console.error("[tablet] member search failed:", error)
    return NextResponse.json({ error: "Could not search the community" }, { status: 502 })
  }
}
