/**
 * The hub's todo list, on tasklist.sh (https://tasklist.sh/llms.txt): a list
 * is nothing but nostr events (kinds 2100–2103) tagged with the list's id on
 * public relays, folded into state by every client. So the same list opens
 * at https://tasklist.sh/#<id>, and anyone there can add or tick a task too.
 *
 * Each person acts under their own key, derived here from the site's secret
 * and who they are (their Discord id, or the name a guest typed), the way
 * tasklist's Telegram bot does: a task marked done on the tablet is signed as
 * the person who did it, and shows their name. The keys never leave the
 * server; a fresh AUTH_SECRET gives everyone fresh keys (old tasks keep the
 * names they were signed with).
 *
 * The list is public to anyone with its id: titles and first names only.
 */

import { createHash } from "crypto"
import { finalizeEvent, getPublicKey, type Event as NostrEvent } from "nostr-tools/pure"
import { SimplePool } from "nostr-tools/pool"

import settings from "@/settings/settings.json"
import { personKey, type HubPerson, type HubTask } from "./hub-types"

const HUB = (settings as { hub?: { tasklistId?: string; tasklistName?: string; tasklistRelays?: string[] } }).hub ?? {}
export const TASKLIST_ID = HUB.tasklistId ?? ""
export const TASKLIST_RELAYS = HUB.tasklistRelays ?? ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://offchain.pub"]
export const TASKLIST_URL = `https://tasklist.sh/#${TASKLIST_ID}`
const CLIENT = "commonshub.brussels"

export const KIND_TASK = 2100
export const KIND_ACTION = 2101
export const KIND_LIST_NAME = 2102
export const KIND_COMMENT = 2103

export type TaskAction = "claim" | "unclaim" | "done" | "undone" | "delete"

/** A person's tasklist key: the same person always gets the same key. */
export function personSecret(p: HubPerson, secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || ""): Uint8Array {
  if (!secret) throw new Error("No AUTH_SECRET: the tasklist keys derive from it")
  return new Uint8Array(createHash("sha256").update(`commonshub.brussels:tasklist:${secret}:${personKey(p)}`).digest())
}

export const personPubkey = (p: HubPerson, secret?: string) => getPublicKey(personSecret(p, secret))

const tag = (e: Pick<NostrEvent, "tags">, name: string) => e.tags.find((t) => t[0] === name)?.[1]
const clip = (s: string | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n)

/**
 * The list's state from its events, by tasklist's rules: in (created_at, id)
 * order, 2100 creates a task, 2101 claims, unclaims (only the assignee),
 * marks done or undone (anyone) or deletes (only its creator). Names come
 * from each event's `name` tag. Unknown kinds and actions are ignored, and
 * every field is capped: events come from anyone who knows the list's id.
 */
export function foldTasks(events: NostrEvent[], listId = TASKLIST_ID): { name?: string; tasks: HubTask[] } {
  const sorted = [...events].filter((e) => e.tags.some((t) => t[0] === "t" && t[1] === listId)).sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  type T = HubTask & { deleted?: boolean }
  const tasks = new Map<string, T>()
  let name: string | undefined
  for (const e of sorted) {
    const who = clip(tag(e, "name"), 60) || "Someone"
    if (e.kind === KIND_TASK) {
      const title = clip(e.content, 300)
      if (!title || tasks.has(e.id)) continue
      tasks.set(e.id, { id: e.id, title, createdAt: e.created_at * 1000, createdBy: who, creatorKey: e.pubkey, comments: [], done: false, doneBy: [] })
    } else if (e.kind === KIND_ACTION) {
      const task = tasks.get(tag(e, "e") ?? "")
      if (!task || task.deleted) continue
      const action = tag(e, "action")
      if (action === "claim") Object.assign(task, { assignee: who, assigneeKey: e.pubkey })
      else if (action === "unclaim" && task.assigneeKey === e.pubkey) Object.assign(task, { assignee: undefined, assigneeKey: undefined })
      else if (action === "done") {
        if (!task.done) Object.assign(task, { done: true, doneAt: e.created_at * 1000, doneBy: [] })
        if (!task.doneBy.includes(who)) task.doneBy.push(who)
      } else if (action === "undone") Object.assign(task, { done: false, doneAt: undefined, doneBy: [] })
      else if (action === "delete" && e.pubkey === task.creatorKey) task.deleted = true
    } else if (e.kind === KIND_COMMENT) {
      const task = tasks.get(tag(e, "e") ?? "")
      const text = e.content.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2000)
      if (!task || task.deleted || !text || task.comments?.some((c) => c.id === e.id)) continue
      ;(task.comments ??= []).push({ id: e.id, by: who, at: e.created_at * 1000, text })
    } else if (e.kind === KIND_LIST_NAME) {
      name = clip(e.content, 48) || name
    }
  }
  return {
    name,
    tasks: [...tasks.values()].filter((t) => !t.deleted).map(({ deleted: _d, ...t }) => t),
  }
}

let pool: SimplePool | null = null
const getPool = () => (pool ??= new SimplePool())

/** The events read last, and the ones this process published since (relays can take a moment to show them). */
let cache: { at: number; events: NostrEvent[] } | null = null
const mine: NostrEvent[] = []
const FRESH_MS = 10_000

/** Every event of the hub's list, merged from all its relays. */
export async function listEvents(): Promise<NostrEvent[]> {
  if (!TASKLIST_ID) return []
  if (!cache || Date.now() - cache.at > FRESH_MS) {
    const events = await getPool().querySync(TASKLIST_RELAYS, { kinds: [KIND_TASK, KIND_ACTION, KIND_LIST_NAME, KIND_COMMENT], "#t": [TASKLIST_ID], limit: 500 }, { maxWait: 3000 })
    cache = { at: Date.now(), events }
  }
  const byId = new Map([...cache.events, ...mine].map((e) => [e.id, e]))
  return [...byId.values()]
}

export async function loadTasks(): Promise<HubTask[]> {
  return foldTasks(await listEvents()).tasks
}

/** Seconds, never twice the same for one person (tasklist folds by created_at: claim then done must stay in order). */
let lastAt = 0
const nextAt = () => (lastAt = Math.max(Math.floor(Date.now() / 1000), lastAt + 1))

/**
 * Sign as `as`, keep the event here (every read from now on includes it, so the screen shows it at
 * once) and push it to the list's relays in the background, again and again until one takes it.
 */
async function publish(as: HubPerson, kind: number, content: string, tags: string[][] = []): Promise<NostrEvent> {
  const event = finalizeEvent(
    { kind, created_at: nextAt(), content, tags: [...tags, ["t", TASKLIST_ID], ["client", CLIENT], ["name", clip(as.name, 60)]] },
    personSecret(as),
  )
  mine.push(event)
  void deliver(event)
  return event
}

/** Waits between tries when no relay takes an event: a relay down for a few minutes doesn't lose it. */
const RETRY_MS = [3_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000]
const outbox = new Set<string>()

/** The events not on any relay yet (still being retried). */
export const pendingEvents = () => outbox.size

async function deliver(event: NostrEvent, attempt = 0): Promise<void> {
  outbox.add(event.id)
  let results: PromiseSettledResult<unknown>[] = []
  try {
    results = await Promise.allSettled(getPool().publish(TASKLIST_RELAYS, event))
  } catch (e) {
    results = [{ status: "rejected", reason: e }]
  }
  if (results.some((r) => r.status === "fulfilled")) return void outbox.delete(event.id)
  const reasons = results.map((r) => (r.status === "rejected" ? String(r.reason) : "")).join("; ").slice(0, 300)
  if (attempt >= RETRY_MS.length) {
    outbox.delete(event.id)
    return console.error(`[tasklist] no relay took ${event.id} after ${attempt + 1} tries: ${reasons}`)
  }
  console.warn(`[tasklist] no relay took ${event.id} (try ${attempt + 1}), again in ${RETRY_MS[attempt] / 1000}s: ${reasons}`)
  setTimeout(() => void deliver(event, attempt + 1), RETRY_MS[attempt]).unref?.()
}

/** The site names the list once: "Commons Hub" on tasklist.sh. */
let named = false
async function ensureNamed(): Promise<void> {
  if (named || !HUB.tasklistName) return
  named = true
  if (!foldTasks(await listEvents()).name) await publish({ name: "Commons Hub" }, KIND_LIST_NAME, HUB.tasklistName).catch(() => (named = false))
}

export async function addTask(title: string, by: HubPerson): Promise<NostrEvent> {
  const text = clip(title, 300)
  if (!text) throw new Error("A task needs a title")
  await ensureNamed()
  return publish(by, KIND_TASK, text)
}

export const actOn = (taskId: string, action: TaskAction, as: HubPerson) => publish(as, KIND_ACTION, "", [["e", taskId], ["action", action]])

/** A comment on a task (its details), as on tasklist.sh: up to 2000 characters, line breaks kept. */
export async function addComment(taskId: string, text: string, by: HubPerson): Promise<NostrEvent> {
  const body = text.replace(/\r\n?/g, "\n").trim().slice(0, 2000)
  if (!body) throw new Error("Write something first")
  return publish(by, KIND_COMMENT, body, [["e", taskId]])
}

/**
 * Delete a task. By tasklist's rules only its creator can, so it's signed with the creator's key:
 * found among the keys the site derives (any member of the Discord server, the guest name the
 * task carries, "Someone at the hub"). A task created elsewhere (on tasklist.sh) can't be.
 */
export async function deleteTask(taskId: string, members: () => Promise<HubPerson[]>): Promise<"deleted" | "not-found" | "not-ours"> {
  const events = await listEvents()
  const created = events.find((e) => e.kind === KIND_TASK && e.id === taskId)
  if (!created || !foldTasks(events).tasks.some((t) => t.id === taskId)) return "not-found"
  const named = clip(tag(created, "name"), 60)
  const guests: HubPerson[] = [...(named ? [{ name: named }] : []), { name: "Someone at the hub" }]
  let creator = guests.find((p) => personPubkey(p) === created.pubkey)
  if (!creator) creator = (await members()).find((p) => personPubkey(p) === created.pubkey)
  if (!creator) return "not-ours"
  await actOn(taskId, "delete", creator)
  return "deleted"
}

/** A task done by one or more people: one "done" each, so each name shows (not twice for the same person). */
export async function markDone(taskId: string, people: HubPerson[]): Promise<void> {
  const already = new Set((cache?.events ?? []).concat(mine).filter((e) => e.kind === KIND_ACTION && tag(e, "e") === taskId && tag(e, "action") === "done").map((e) => e.pubkey))
  for (const p of people) if (!already.has(personPubkey(p))) await actOn(taskId, "done", p)
}
