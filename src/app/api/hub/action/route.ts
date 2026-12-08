import { NextResponse } from "next/server"

import settings from "@/settings/settings.json"
import { isDiscordConfigured, listGuildMembers, sendMessage } from "@/lib/discord"
import { dayKey } from "@/lib/events-board-format"
import { hubAccess, peopleFrom, personFrom } from "@/lib/hub-access"
import { checkIn, checkOut } from "@/lib/hub-checkins"
import { actOn, addComment, addTask, deleteTask, markDone } from "@/lib/hub-tasklist"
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
 * What "Today at the Commons Hub" does (lib/hub-types.ts HubAction):
 * check in, add a todo, claim one, mark one done, comment on one (its
 * details), delete one, record a contribution (a todo added already done),
 * thank someone (#praise on Discord).
 *
 * From the hub's paired tablet, for whoever is standing there (they pick
 * themselves); for a member signed in on /today, always as that member,
 * whatever the request names, except checking in someone else
 * (someoneElse: true). Nobody else.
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
  /** The one acting: the member on /today, else who the tablet picked. */
  const one = async (input: unknown) => me ?? (await personFrom(input))
  const many = async (input: unknown) => (me ? [me] : await peopleFrom(input))
  const taskId = typeof body.taskId === "string" && /^[0-9a-f]{64}$/.test(body.taskId) ? body.taskId : null

  try {
    switch (body.type) {
      case "checkin": {
        // A member on /today may check in someone else who came in (as the tablet does); otherwise themselves.
        const person = me && body.someoneElse === true ? await personFrom(body.person) : await one(body.person)
        if (!person) return bad("Pick your name, or type it")
        const entry = await checkIn(person, dayKey(now), now)
        return NextResponse.json({ ok: true, checkIn: entry })
      }
      case "checkout": {
        const person = await one(body.person)
        if (!person) return bad("Pick who is leaving")
        await checkOut(person, dayKey(now), now)
        return NextResponse.json({ ok: true })
      }
      case "add": {
        const title = text(body.title, 300)
        if (title.length < 3) return bad("Say what needs doing")
        const by = me ?? (await personFrom(body.by)) ?? { name: "Someone at the hub" }
        const assignee = body.assignee ? await personFrom(body.assignee) : null
        const task = await addTask(title, by)
        if (assignee) await actOn(task.id, "claim", assignee)
        return NextResponse.json({ ok: true, taskId: task.id })
      }
      case "claim": {
        const person = await one(body.person)
        if (!taskId || !person) return bad("Pick a todo and who takes it")
        await actOn(taskId, "claim", person)
        return NextResponse.json({ ok: true })
      }
      case "done": {
        // On /today: you, and whoever did it with you (`with`); on the tablet, who it picked.
        const people = me ? [me, ...(await peopleFrom(body.with)).filter((p) => (p.discordId ? p.discordId !== me.discordId : p.name !== me.name))] : await many(body.people)
        if (!taskId || people.length === 0) return bad("Pick who did it")
        await markDone(taskId, people)
        return NextResponse.json({ ok: true })
      }
      case "comment": {
        // Line breaks kept: a comment is the task's details.
        const comment = typeof body.text === "string" ? body.text.replace(/\r\n?/g, "\n").trim().slice(0, 2000) : ""
        if (!taskId || !comment) return bad("Write something first")
        const by = me ?? (await personFrom(body.by)) ?? { name: "Someone at the hub" }
        await addComment(taskId, comment, by)
        return NextResponse.json({ ok: true })
      }
      case "delete": {
        if (!taskId) return bad("Pick a todo")
        const members = async () => (isDiscordConfigured() ? (await listGuildMembers(settings.discord.guildId)).map((m) => ({ discordId: m.id, name: m.displayName })) : [])
        const r = await deleteTask(taskId, members)
        if (r === "not-found") return bad("That todo isn't on the list anymore", 404)
        if (r === "not-ours") return bad("This todo was added on tasklist.sh: only whoever added it can delete it, there.", 409)
        return NextResponse.json({ ok: true })
      }
      case "contribution": {
        const people = await many(body.people)
        if (people.length === 0) return bad("Pick who did it")
        const minutes = Number(body.minutes)
        const time = Number.isFinite(minutes) && minutes > 0 ? (minutes >= 60 ? ` (${+(minutes / 60).toFixed(1)} h)` : ` (${Math.round(minutes)} min)`) : ""
        let id = taskId
        if (!id) {
          const title = text(body.title, 280)
          if (title.length < 3) return bad("Say what you did")
          id = (await addTask(`${title}${time}`, people[0])).id
        }
        await markDone(id, people)
        return NextResponse.json({ ok: true, taskId: id })
      }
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
      default:
        return bad("Unknown action")
    }
  } catch (error) {
    console.error("[hub] action failed:", error)
    return bad("That didn't go through, please try again", 502)
  }
}
