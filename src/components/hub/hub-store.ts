"use client"

/**
 * The hub app's own copy of its events, on this device: what it signed and still has to send
 * (the outbox) and what it read (the inbox, the todo list's events). The screen shows these, so
 * an action shows the moment it's tapped, everything keeps working offline, and the network
 * catches up in the background when it's back.
 *
 * Events are signed here with this device's key (components/nostr-provider loadKeys: made once,
 * kept in this browser, never sent anywhere). The site vouches for it: the tablet's at pairing
 * (/api/tablet/key), a member's when they sign in (components/member-key-link).
 */

import { useSyncExternalStore } from "react"
import { finalizeEvent, getPublicKey } from "nostr-tools/pure"
import { SimplePool } from "nostr-tools/pool"
import { encrypt, getConversationKey } from "nostr-tools/nip44"

import { loadKeys } from "@/components/nostr-provider"
import { TASK_KINDS, TASKLIST_ID, TASKLIST_RELAYS, type CheckIn, type SignedEvent, type Template } from "@/lib/hub-events"

/** What an event in the outbox means to the screen before the site has it (it can't read it: encrypted). */
export type Presence = { checkin?: CheckIn; checkout?: { key: string; at: number } }
export type OutboxItem = { event: SignedEvent; relays: string[]; attempts: number; nextAt: number; error?: string; meta?: Presence; sentAt?: number }

export type HubSnapshot = {
  pubkey: string
  /** Not sent yet: shown as if done. */
  outbox: OutboxItem[]
  /** Sent in the last minutes (the site may not show them yet). */
  recent: OutboxItem[]
  /** The todo list's events: from the relays, kept here, plus ours. */
  tasks: SignedEvent[]
  /** The list's events are here (read from the relays, or kept from before): fold them. */
  ready: boolean
  online: boolean
}

const OUTBOX_KEY = "hub_outbox_v1"
const INBOX_KEY = "hub_inbox_v1"
const INBOX_CAP = 3000
/** Waits between tries, then every five minutes: an event is never dropped. */
const BACKOFF_MS = [2_000, 5_000, 15_000, 30_000, 60_000, 120_000, 300_000]
const RECENT_MS = 3 * 60_000
/** How often the whole list is read again from the site: what this device missed (asleep, a relay down) comes back. */
const RESYNC_MS = 60_000

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    console.warn("[hub] could not keep", key, e)
  }
}

export class HubStore {
  private sk: Uint8Array
  readonly pubkey: string
  private outbox: OutboxItem[]
  private recent: OutboxItem[] = []
  private inbox: Map<string, SignedEvent>
  private ready: boolean
  private online = typeof navigator === "undefined" ? true : navigator.onLine
  private listeners = new Set<() => void>()
  private snap: HubSnapshot
  private pool: SimplePool | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private lastAt = 0
  private stopFns: Array<() => void> = []

  constructor(opts: { sk?: Uint8Array; pool?: SimplePool } = {}) {
    this.sk = opts.sk ?? loadKeys()
    this.pubkey = getPublicKey(this.sk)
    this.pool = opts.pool ?? null
    this.outbox = read<OutboxItem[]>(OUTBOX_KEY, [])
    const kept = read<SignedEvent[]>(INBOX_KEY, [])
    this.inbox = new Map(kept.map((e) => [e.id, e]))
    // Kept from before, it may have missed things since: shown at once only offline, else as soon as the list is read again.
    this.ready = kept.length > 0 && !this.online
    this.snap = this.build()
  }

  // ── for React ──
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  snapshot = () => this.snap
  private build(): HubSnapshot {
    const now = Date.now()
    this.recent = this.recent.filter((i) => now - (i.sentAt ?? 0) < RECENT_MS)
    const tasks = new Map(this.inbox)
    for (const i of this.outbox) if (TASK_KINDS.includes(i.event.kind)) tasks.set(i.event.id, i.event)
    return { pubkey: this.pubkey, outbox: this.outbox, recent: this.recent, tasks: [...tasks.values()], ready: this.ready, online: this.online }
  }
  private changed() {
    this.snap = this.build()
    for (const fn of this.listeners) fn()
  }
  private persist(soon = false) {
    const save = () => {
      write(OUTBOX_KEY, this.outbox)
      const events = [...this.inbox.values()].sort((a, b) => b.created_at - a.created_at).slice(0, INBOX_CAP)
      write(INBOX_KEY, events)
    }
    if (!soon) return save()
    if (this.persistTimer) return
    this.persistTimer = setTimeout(() => ((this.persistTimer = null), save()), 1000)
  }

  // ── signing ──

  /** Seconds, never twice the same on this device (tasklist folds by created_at: claim then done stay in order). */
  nextAt(): number {
    const last = this.outbox.length ? this.outbox[this.outbox.length - 1].event.created_at : 0
    this.lastAt = Math.max(Math.floor(Date.now() / 1000), this.lastAt + 1, last + 1)
    return this.lastAt
  }

  /** Sign and keep it to send: on the screen at once, on the relays when they answer. */
  queue(template: Template, relays: string[], meta?: Presence): SignedEvent {
    const event = finalizeEvent(template, this.sk) as SignedEvent
    if (this.inbox.size) this.ready = true
    this.outbox = [...this.outbox, { event, relays, attempts: 0, nextAt: 0, ...(meta ? { meta } : {}) }]
    this.persist()
    this.changed()
    void this.flush()
    return event
  }

  /** NIP-44, to the site's key: only the site reads it. */
  encryptTo(pubkey: string, value: unknown): string {
    return encrypt(JSON.stringify(value), getConversationKey(this.sk, pubkey))
  }

  // ── the network, in the background ──

  private getPool() {
    return (this.pool ??= new SimplePool())
  }

  /** Send what's due, each on its own (a slow relay holds up nothing else); what no relay takes stays, and is tried again later. */
  async flush(): Promise<void> {
    if (!this.online) return
    const now = Date.now()
    await Promise.all(this.outbox.filter((i) => i.nextAt <= now && !this.inFlight.has(i.event.id)).map((i) => this.send(i)))
  }

  private inFlight = new Set<string>()
  private async send(item: OutboxItem): Promise<void> {
    this.inFlight.add(item.event.id)
    let ok = false
    let error = ""
    try {
      const results = await Promise.allSettled(this.getPool().publish(item.relays, item.event as Parameters<SimplePool["publish"]>[1]))
      ok = results.some((r) => r.status === "fulfilled")
      error = results.map((r) => (r.status === "rejected" ? String(r.reason) : "")).filter(Boolean).join("; ").slice(0, 200)
    } catch (e) {
      error = String(e)
    } finally {
      this.inFlight.delete(item.event.id)
    }
    if (ok) {
      this.outbox = this.outbox.filter((i) => i.event.id !== item.event.id)
      if (TASK_KINDS.includes(item.event.kind)) this.inbox.set(item.event.id, item.event)
      if (item.meta) this.recent = [...this.recent, { ...item, sentAt: Date.now() }]
    } else {
      const attempts = item.attempts + 1
      this.outbox = this.outbox.map((i) => (i.event.id === item.event.id ? { ...i, attempts, nextAt: Date.now() + BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)], error } : i))
    }
    this.persist()
    this.changed()
  }

  /** Take in events read from the relays (the todo list). */
  receive(events: SignedEvent[]) {
    let added = false
    for (const e of events) {
      if (!this.inbox.has(e.id)) {
        this.inbox.set(e.id, e)
        added = true
      }
    }
    if (added) {
      this.persist(true)
      this.changed()
    }
  }

  private setReady() {
    if (this.ready) return
    this.ready = true
    this.changed()
  }

  /** Read the list's events live, send the outbox now and whenever the network comes back. */
  start() {
    if (this.timer) return
    const onOnline = () => ((this.online = true), this.changed(), void this.flush(), this.listen())
    const onOffline = () => ((this.online = false), this.changed())
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    // Back to this tab (or the laptop woke up): the relays' connections may be gone.
    const onShow = () => {
      if (document.visibilityState === "visible") this.listen()
    }
    document.addEventListener("visibilitychange", onShow)
    this.stopFns.push(() => document.removeEventListener("visibilitychange", onShow))
    this.timer = setInterval(() => {
      if (this.online && document.visibilityState === "visible" && Date.now() - this.syncedAt > RESYNC_MS) void this.resync()
      // Recent ones age out of the screen's "just sent" even with nothing else happening.
      if (this.recent.length) this.changed()
      void this.flush()
    }, 5_000)
    this.stopFns.push(() => window.removeEventListener("online", onOnline), () => window.removeEventListener("offline", onOffline))
    this.listen()
    void this.flush()
  }

  private syncedAt = 0
  /** The whole list as the site read it from the relays, in one request. */
  private async resync(): Promise<void> {
    if (!TASKLIST_ID || typeof fetch === "undefined") return
    this.syncedAt = Date.now()
    try {
      const d = (await (await fetch("/api/hub/events", { cache: "no-store" })).json()) as { events?: SignedEvent[] }
      if (!d.events?.length) return
      this.receive(d.events)
      this.setReady()
    } catch {}
  }

  private sub: { close: () => void } | null = null
  private listen() {
    if (!TASKLIST_ID || !this.online) return
    void this.resync()
    this.sub?.close()
    const batch: SignedEvent[] = []
    let flushBatch: ReturnType<typeof setTimeout> | null = null
    this.sub = this.getPool().subscribeMany(
      TASKLIST_RELAYS,
      // All of it, never "since the newest kept here": an event missed before that one would never come back,
      // and two people would see two different lists.
      [{ kinds: TASK_KINDS, "#t": [TASKLIST_ID], limit: 1000 }] as unknown as Parameters<SimplePool["subscribeMany"]>[1],
      {
        onevent: (e) => {
          batch.push(e as SignedEvent)
          flushBatch ??= setTimeout(() => ((flushBatch = null), this.receive(batch.splice(0))), 200)
        },
        oneose: () => {
          this.receive(batch.splice(0))
          this.setReady()
        },
      },
    )
    // A relay that never answers doesn't keep the screen on the site's copy for long.
    setTimeout(() => this.setReady(), 4_000)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.sub?.close()
    this.sub = null
    for (const f of this.stopFns.splice(0)) f()
  }
}

let shared: HubStore | null = null
/** The device's store (one per page), started on first use. */
export function hubStore(): HubStore {
  if (!shared) {
    shared = new HubStore()
    shared.start()
  }
  return shared
}

const SERVER_SNAPSHOT: HubSnapshot = { pubkey: "", outbox: [], recent: [], tasks: [], ready: false, online: true }

export function useHubStore(): HubSnapshot {
  return useSyncExternalStore(
    (fn) => (typeof window === "undefined" ? () => {} : hubStore().subscribe(fn)),
    () => hubStore().snapshot(),
    () => SERVER_SNAPSHOT,
  )
}

/** Only for tests: a fresh store. */
export function _setHubStore(s: HubStore | null) {
  shared?.stop()
  shared = s
}
