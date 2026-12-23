/**
 * The hub's events, the same in the browser and on the server: the todo list (tasklist.sh kinds
 * 2100–2103, https://tasklist.sh/llms.txt) and check-ins.
 *
 * Every device signs its own events with its own key (components/nostr-provider: made once,
 * kept in the browser, never sent anywhere). The site vouches for the keys it trusts: each
 * member's devices (kind 31926 for the member, /api/nostr/link) and the hub's tablet once
 * paired (/api/tablet/key). An event names who it is for (`name`, and `discord` for a member),
 * so the tablet signs for whoever is standing there.
 */

import settings from "@/settings/settings.json"
import type { HubPerson, HubTask } from "./hub-types"

const HUB = (settings as { hub?: { tasklistId?: string; tasklistRelays?: string[] } }).hub ?? {}
export const TASKLIST_ID = HUB.tasklistId ?? ""
export const TASKLIST_RELAYS = HUB.tasklistRelays ?? ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://offchain.pub"]
export const TASKLIST_URL = `https://tasklist.sh/#${TASKLIST_ID}`
export const CLIENT = "commonshub.brussels"
/** The community's relays (check-ins): writes from keys the site vouches for. Same as lib/nostr-server RELAYS. */
export const COMMUNITY_RELAYS: string[] = (settings as { nostr?: { relays?: string[] } }).nostr?.relays ?? ["wss://relay.commonshub.brussels", "wss://relay.commonshub.dev"]

export const KIND_TASK = 2100
export const KIND_ACTION = 2101
export const KIND_LIST_NAME = 2102
export const KIND_COMMENT = 2103
export const TASK_KINDS = [KIND_TASK, KIND_ACTION, KIND_LIST_NAME, KIND_COMMENT]
/** Check-ins and check-outs: app data, encrypted to the site's key (NIP-44). */
export const KIND_APP_DATA = 30078

export type TaskAction = "claim" | "unclaim" | "done" | "undone" | "delete"

export type SignedEvent = { id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string }
export type Template = { kind: number; created_at: number; tags: string[][]; content: string }

const tag = (e: Pick<SignedEvent, "tags">, name: string) => e.tags.find((t) => t[0] === name)?.[1]
export const clip = (s: string | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n)
const discordOf = (e: Pick<SignedEvent, "tags">) => {
  const d = tag(e, "discord")
  return d && /^\d{5,25}$/.test(d) ? d : undefined
}

/**
 * The list's state from its events, by tasklist's rules: in (created_at, id) order, 2100 creates
 * a task, 2101 claims, unclaims (the assignee), marks done or undone (anyone) or deletes (its
 * creator). On the site, a key it vouches for (`trusted`) may also unclaim and delete: a todo
 * added on the tablet can be deleted from a phone. Names come from each event's `name` tag.
 * Unknown kinds and actions are ignored, and every field is capped: events come from anyone
 * who knows the list's id.
 */
export function foldTasks(events: SignedEvent[], listId = TASKLIST_ID, opts: { trusted?: Set<string> } = {}): { name?: string; tasks: HubTask[] } {
  const trusted = opts.trusted ?? new Set<string>()
  const sorted = [...events].filter((e) => e.tags.some((t) => t[0] === "t" && t[1] === listId)).sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  type T = HubTask & { deleted?: boolean }
  const tasks = new Map<string, T>()
  let name: string | undefined
  for (const e of sorted) {
    const who = clip(tag(e, "name"), 60) || "Someone"
    if (e.kind === KIND_TASK) {
      const title = clip(e.content, 300)
      if (!title || tasks.has(e.id)) continue
      const discordId = discordOf(e)
      tasks.set(e.id, { id: e.id, title, createdAt: e.created_at * 1000, createdBy: who, creatorKey: e.pubkey, ...(discordId ? { creatorDiscordId: discordId } : {}), comments: [], done: false, doneBy: [] })
    } else if (e.kind === KIND_ACTION) {
      const task = tasks.get(tag(e, "e") ?? "")
      if (!task || task.deleted) continue
      const action = tag(e, "action")
      if (action === "claim") Object.assign(task, { assignee: who, assigneeKey: e.pubkey, assigneeDiscordId: discordOf(e) })
      else if (action === "unclaim" && (task.assigneeKey === e.pubkey || trusted.has(e.pubkey))) Object.assign(task, { assignee: undefined, assigneeKey: undefined, assigneeDiscordId: undefined })
      else if (action === "done") {
        if (!task.done) Object.assign(task, { done: true, doneAt: e.created_at * 1000, doneBy: [], donePeople: [] })
        if (!task.doneBy.includes(who)) {
          const discordId = discordOf(e)
          task.doneBy.push(who)
          ;(task.donePeople ??= []).push({ name: who, ...(discordId ? { discordId } : {}) })
        }
      } else if (action === "undone") Object.assign(task, { done: false, doneAt: undefined, doneBy: [], donePeople: undefined })
      else if (action === "delete" && (e.pubkey === task.creatorKey || trusted.has(e.pubkey))) task.deleted = true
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
    tasks: [...tasks.values()]
      .filter((t) => !t.deleted)
      .map(({ deleted: _d, ...t }) => {
        // Not undefined keys: the same shape whichever way a todo got there.
        for (const k of Object.keys(t) as Array<keyof HubTask>) if (t[k] === undefined) delete t[k]
        return t
      }),
  }
}

// ── what a device signs ─────────────────────────────────────────────────────

const whoTags = (p: HubPerson): string[][] => [["name", clip(p.name, 60) || "Someone"], ...(p.discordId && /^\d{5,25}$/.test(p.discordId) ? [["discord", p.discordId]] : [])]
const base = (listId: string) => [["t", listId], ["client", CLIENT]]

export function taskTemplate(title: string, by: HubPerson, createdAt: number, listId = TASKLIST_ID): Template {
  const text = clip(title, 300)
  if (!text) throw new Error("A task needs a title")
  return { kind: KIND_TASK, created_at: createdAt, content: text, tags: [...base(listId), ...whoTags(by)] }
}

export function actionTemplate(taskId: string, action: TaskAction, as: HubPerson, createdAt: number, listId = TASKLIST_ID): Template {
  return { kind: KIND_ACTION, created_at: createdAt, content: "", tags: [["e", taskId], ["action", action], ...base(listId), ...whoTags(as)] }
}

/** A comment on a task (its details), as on tasklist.sh: up to 2000 characters, line breaks kept. */
export function commentTemplate(taskId: string, text: string, by: HubPerson, createdAt: number, listId = TASKLIST_ID): Template {
  const body = text.replace(/\r\n?/g, "\n").trim().slice(0, 2000)
  if (!body) throw new Error("Write something first")
  return { kind: KIND_COMMENT, created_at: createdAt, content: body, tags: [["e", taskId], ...base(listId), ...whoTags(by)] }
}

// ── check-ins ───────────────────────────────────────────────────────────────

export const checkInTag = (day: string) => `hub-checkin:${day}`
export const checkOutTag = (day: string) => `hub-checkout:${day}`

export interface CheckIn {
  key: string
  name: string
  discordId?: string
  /** Milliseconds. */
  at: number
}

/** A check-in (someone is in the space today) or a check-out; `content` is already encrypted to the site. */
export function presenceTemplate(kind: "in" | "out", day: string, encrypted: string, createdAt: number, nonce: string): Template {
  const t = kind === "in" ? checkInTag(day) : checkOutTag(day)
  return { kind: KIND_APP_DATA, created_at: createdAt, content: encrypted, tags: [["d", `${t}:${nonce}`], ["t", t]] }
}
