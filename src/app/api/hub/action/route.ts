import { NextResponse } from "next/server"

import settings from "@/settings/settings.json"
import { isDiscordConfigured, sendMessage } from "@/lib/discord"
import { contributionsChanged } from "@/lib/hub-contributions"
import { hubAccess, peopleFrom, personFrom } from "@/lib/hub-access"
import { andList, type HubPerson } from "@/lib/hub-types"

export const dynamic = "force-dynamic"

/** The tablet and /today together: sixty actions in ten minutes is plenty. */
const WINDOW_MS = 10 * 60_000
const MAX_PER_WINDOW = 60
const recent: number[] = []

const text = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "")
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** How a person shows in Discord: a mention for a member, the name for a guest. */
const mention = (p: HubPerson) => (p.discordId ? `<@${p.discordId}>` : p.name)

/**
 * What "Today at the Commons Hub" can't do as a nostr event: thanking someone (#praise on
 * Discord), and saying that todos were done or undone, so #contributions says so
 * (lib/hub-contributions). Checking in, the todos and their comments are signed on the device itself
 * (components/hub/hub-store), never here.
 *
 * From the hub's paired tablet, for whoever is standing there; for a member signed in on
 * /today, always as that member. Nobody else.
 */
export async function POST(request: Request) {
  const access = await hubAccess(request)
  if (!access.tablet && !access.me) return bad("Sign in as a member, or use the hub's tablet", 403)

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return bad("Invalid request")
  }

  const now = Date.now()
  while (recent.length && recent[0] < now - WINDOW_MS) recent.shift()
  if (recent.length >= MAX_PER_WINDOW) return bad("Too many at once, try again in a few minutes", 429)
  recent.push(now)

  const me = access.me ? ({ ...(access.me.discordId ? { discordId: access.me.discordId } : {}), name: access.me.name } as HubPerson) : null

  try {
    switch (body.type) {
      case "thanks": {
        const to = (await peopleFrom(body.to)).filter((p) => !me || (p.discordId ? p.discordId !== me.discordId : p.name !== me.name))
        const message = text(body.message, 500)
        if (to.length === 0) return bad("Pick who to thank")
        const from = me ?? (body.from ? await personFrom(body.from) : null)
        if (!isDiscordConfigured()) return bad("Discord is not available right now", 503)
        const what = message ? ` ${/^for\b/i.test(message) ? message : `for ${message.replace(/^[a-z]/, (c) => c.toLowerCase())}`}` : ""
        const line = `Thank you ${andList(to.map(mention))}${what}!${from ? ` From ${mention(from)}` : ""}, at the hub today.`
        await sendMessage(settings.discord.channels.praise, line)
        return NextResponse.json({ ok: true })
      }
      case "todos": {
        // Todos marked done or undone on the device (signed there): #contributions follows, once the time to undo has passed.
        const ids = Array.isArray(body.done) ? body.done.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x)).slice(0, 10) : []
        contributionsChanged(ids)
        return NextResponse.json({ ok: true })
      }
      default:
        // Check-ins and todos are signed on the device now: an old page, reload it.
        return bad("Please reload the page", 410)
    }
  } catch (error) {
    console.error("[hub] action failed:", error)
    return bad("That didn't go through, please try again", 502)
  }
}
