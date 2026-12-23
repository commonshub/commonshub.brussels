/**
 * Todos done at the hub, told in #contributions on Discord: who did what. Ten seconds after it was
 * marked done, so a mistake can be undone first; undone later, the message goes; someone added
 * ("with Bob"), it is edited.
 *
 * Nothing is kept here about what was posted (the site's own files don't survive a deploy): each
 * message links to its todo, and the channel is read before posting.
 *
 * The list is open to anyone with its id, so only a "done" signed by a key the site vouches for,
 * or announced by a signed-in member or the hub's tablet (/api/hub/action), is posted.
 */

import settings from "@/settings/settings.json"
import { discordFetch, isDiscordConfigured } from "./discord"
import { foldTasks, KIND_ACTION, type SignedEvent } from "./hub-events"
import { listEvents } from "./hub-tasklist"
import { andList, type HubPerson, type HubTask } from "./hub-types"
import { trustedKeys } from "./nostr-trust"

export const UNDO_MS = 10_000
const WINDOW_MS = 24 * 3_600_000
/** Posting started then: what was done before isn't told afterwards. */
const SINCE = Date.parse("2026-12-23T15:37:00Z")
const SITE = "https://commonshub.brussels"
const CHANNEL = settings.discord.channels.contributions
const LINK = /\/today#todo-([0-9a-f]{64})/

/** Only production tells Discord: staging and previews share the list and the bot's token. */
const enabled = () => isDiscordConfigured() && process.env.NODE_ENV === "production" && process.env.BASE_URL?.replace(/\/$/, "") === SITE

const plain = (s: string) => s.replace(/[<>@#[\]`*_~|\\]/g, "").replace(/\s+/g, " ").trim()
const mention = (p: HubPerson) => (p.discordId ? `<@${p.discordId}>` : plain(p.name) || "Someone")

/** "✅ @Daphné and Bob did “Hoover the coworking”. Thank you!" */
export function contributionMessage(t: Pick<HubTask, "id" | "title" | "doneBy" | "donePeople">): string {
  const people = t.donePeople?.length ? t.donePeople : t.doneBy.map((name) => ({ name }))
  return `✅ ${andList(people.map(mention)) || "Someone"} did “[${plain(t.title).slice(0, 200) || "a todo"}](<${SITE}/today#todo-${t.id}>)”. Thank you!`
}

export type Posted = { id: string; taskId: string; content: string }
export type Change = { do: "post"; content: string } | { do: "edit"; messageId: string; content: string } | { do: "delete"; messageId: string }

/**
 * What to change in the channel so it says what the list says. `tasks`: with only the "done"s we
 * can tell about; `all`: as everyone sees the list. A message is only taken back or edited when
 * both agree: which "done"s were announced is forgotten at a restart.
 */
export function contributionChanges(tasks: HubTask[], posted: Posted[], now: number, since = SINCE, all: HubTask[] = tasks): Change[] {
  const changes: Change[] = []
  const seen = new Map(all.map((t) => [t.id, t]))
  const byTask = new Map<string, Posted>()
  for (const p of posted) if (!byTask.has(p.taskId)) byTask.set(p.taskId, p)
  for (const t of tasks) {
    const message = byTask.get(t.id)
    if (!t.done) {
      // Not when the todo is missing from the list (the relays may just not have answered).
      if (message && !seen.get(t.id)?.done) changes.push({ do: "delete", messageId: message.id })
      continue
    }
    const at = t.doneAt ?? 0
    if (at < since || at < now - WINDOW_MS || at > now - UNDO_MS) continue
    const content = contributionMessage(t)
    if (!message) changes.push({ do: "post", content })
    else if (message.content !== content && seen.get(t.id)?.doneBy.length === t.doneBy.length) changes.push({ do: "edit", messageId: message.id, content })
  }
  return changes
}

/** "Done"s announced by a signed-in member or the tablet, whose key may not be vouched for (yet). */
const announced = new Set<string>()

/** The list with only the "done"s we can tell about. */
export function vouchedTasks(events: SignedEvent[], trusted: Set<string>, ids: Set<string> = announced, listId?: string): HubTask[] {
  const isDone = (e: SignedEvent) => e.kind === KIND_ACTION && e.tags.some((t) => t[0] === "action" && t[1] === "done")
  return foldTasks(events.filter((e) => !isDone(e) || trusted.has(e.pubkey) || ids.has(e.id)), listId, { trusted }).tasks
}

async function readPosted(now: number): Promise<Posted[]> {
  const res = await discordFetch(`/channels/${CHANNEL}/messages?limit=100`, { cache: "no-store" })
  if (!res.ok) throw new Error(`#contributions can't be read: ${res.status}`)
  const messages = (await res.json()) as Array<{ id: string; content: string; timestamp: string; author?: { bot?: boolean } }>
  return messages.flatMap((m) => {
    const taskId = m.author?.bot && Date.parse(m.timestamp) > now - WINDOW_MS - 3_600_000 ? LINK.exec(m.content)?.[1] : undefined
    return taskId ? [{ id: m.id, taskId, content: m.content }] : []
  })
}

let running: Promise<void> | null = null
let again = false

/** Bring the channel up to date with the list; one at a time. */
export function syncContributions(): Promise<void> {
  if (!enabled()) return Promise.resolve()
  if (running) return (again = true), running
  running = (async () => {
    do {
      again = false
      const [events, trusted] = await Promise.all([listEvents({ fresh: true }), trustedKeys().catch(() => new Set<string>())])
      const now = Date.now()
      const tasks = vouchedTasks(events as SignedEvent[], trusted)
      // Nothing of the last day on the list: nothing to post, edit or take back.
      if (!events.some((e) => e.kind === KIND_ACTION && e.created_at * 1000 > now - WINDOW_MS)) continue
      const all = foldTasks(events as SignedEvent[], undefined, { trusted }).tasks
      for (const c of contributionChanges(tasks, await readPosted(now), now, SINCE, all)) {
        const path = `/channels/${CHANNEL}/messages`
        // Named, not pinged.
        const body = c.do === "delete" ? undefined : JSON.stringify({ content: c.content, allowed_mentions: { parse: [] } })
        const res = await discordFetch(c.do === "post" ? path : `${path}/${c.messageId}`, { method: c.do === "post" ? "POST" : c.do === "edit" ? "PATCH" : "DELETE", ...(body ? { body } : {}) })
        if (!res.ok) console.error(`[hub] #contributions ${c.do} failed:`, res.status, (await res.text()).slice(0, 200))
      }
    } while (again)
  })()
    .catch((error) => console.error("[hub] #contributions sync failed:", error))
    .finally(() => (running = null))
  return running
}

/** A device says its todos changed: look once the time to undo has passed, and again in case the relays were slow. */
export function contributionsChanged(doneIds: string[] = []) {
  if (!enabled()) return
  for (const id of doneIds) announced.add(id)
  while (announced.size > 500) announced.delete(announced.values().next().value!)
  for (const ms of [UNDO_MS + 1_000, 45_000]) setTimeout(() => void syncContributions(), ms).unref?.()
}
