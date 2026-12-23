/**
 * The hub's todo list on the server: reading it, and the hub's own scheduled todos.
 *
 * A list is nothing but nostr events (kinds 2100–2103, lib/hub-events) tagged with the list's
 * id on public relays, folded into state by every client: the same list opens at
 * https://tasklist.sh/#<id>. People's todos are signed on their own device (the tablet, a
 * member's browser), never here. The site signs only what it does itself: the recurring
 * todos (lib/hub-recurring), as "Commons Hub".
 *
 * Todos from before devices signed carry keys derived here per person (personPubkey): still
 * read, so "assigned to you" keeps working for them.
 *
 * The list is public to anyone with its id: titles and first names only.
 */

import { createHash } from "crypto"
import { finalizeEvent, getPublicKey, type Event as NostrEvent } from "nostr-tools/pure"
import { SimplePool } from "nostr-tools/pool"

import settings from "@/settings/settings.json"
import { personKey, type HubPerson, type HubTask } from "./hub-types"
import { actionTemplate, foldTasks, KIND_ACTION, KIND_COMMENT, KIND_LIST_NAME, KIND_TASK, taskTemplate, TASKLIST_ID, TASKLIST_RELAYS, type TaskAction } from "./hub-events"
import { trustedKeys } from "./nostr-trust"

export { foldTasks, KIND_ACTION, KIND_COMMENT, KIND_LIST_NAME, KIND_TASK, TASKLIST_ID, TASKLIST_RELAYS, TASKLIST_URL, type TaskAction } from "./hub-events"

const HUB_NAME = (settings as { hub?: { tasklistName?: string } }).hub?.tasklistName

/** A person's tasklist key, derived from the site's secret: the todos signed before devices signed their own, and the hub's recurring todos. */
export function personSecret(p: HubPerson, secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || ""): Uint8Array {
  if (!secret) throw new Error("No AUTH_SECRET: the tasklist keys derive from it")
  return new Uint8Array(createHash("sha256").update(`commonshub.brussels:tasklist:${secret}:${personKey(p)}`).digest())
}

export const personPubkey = (p: HubPerson, secret?: string) => getPublicKey(personSecret(p, secret))

let pool: SimplePool | null = null
const getPool = () => (pool ??= new SimplePool())

/** The events read last, and the ones this process published since (relays can take a moment to show them). */
let cache: { at: number; events: NostrEvent[] } | null = null
const mine: NostrEvent[] = []
const FRESH_MS = 10_000

/** Every event of the hub's list, merged from all its relays. */
export async function listEvents(opts: { fresh?: boolean } = {}): Promise<NostrEvent[]> {
  if (!TASKLIST_ID) return []
  if (!cache || opts.fresh || Date.now() - cache.at > FRESH_MS) {
    const events = await getPool().querySync(TASKLIST_RELAYS, { kinds: [KIND_TASK, KIND_ACTION, KIND_LIST_NAME, KIND_COMMENT], "#t": [TASKLIST_ID], limit: 1000 }, { maxWait: 3000 })
    cache = { at: Date.now(), events }
  }
  const byId = new Map([...cache.events, ...mine].map((e) => [e.id, e]))
  return [...byId.values()]
}

/** The list's todos, with the deletes and unclaims of the keys the site vouches for. */
export async function loadTasks(): Promise<HubTask[]> {
  const [events, trusted] = await Promise.all([listEvents(), trustedKeys().catch(() => new Set<string>())])
  return foldTasks(events, TASKLIST_ID, { trusted }).tasks
}

/** Seconds, never twice the same (tasklist folds by created_at: two actions must stay in order). */
let lastAt = 0
const nextAt = () => (lastAt = Math.max(Math.floor(Date.now() / 1000), lastAt + 1))

/** Sign as the hub (its own scheduled todos), keep the event (reads include it) and push it to the relays in the background. */
function publish(as: HubPerson, template: { kind: number; created_at: number; tags: string[][]; content: string }): NostrEvent {
  const event = finalizeEvent(template, personSecret(as))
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
  if (named || !HUB_NAME) return
  named = true
  if (!foldTasks(await listEvents()).name) {
    try {
      publish({ name: "Commons Hub" }, { kind: KIND_LIST_NAME, created_at: nextAt(), content: HUB_NAME, tags: [["t", TASKLIST_ID], ["client", "commonshub.brussels"], ["name", "Commons Hub"]] })
    } catch {
      named = false
    }
  }
}

/** A todo the hub adds itself (a recurring one), signed as `by`. */
export async function addTask(title: string, by: HubPerson): Promise<NostrEvent> {
  await ensureNamed()
  return publish(by, taskTemplate(title, by, nextAt()))
}

/** An action the hub takes itself on its own todos (removing a past recurring one). */
export const actOn = (taskId: string, action: TaskAction, as: HubPerson) => Promise.resolve(publish(as, actionTemplate(taskId, action, as, nextAt())))
