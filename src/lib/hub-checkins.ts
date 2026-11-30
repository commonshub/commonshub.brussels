/**
 * "I'm here" on the hub's tablet: someone who came in with someone else (the
 * door only knows who opened it) says they are in the space today.
 *
 * Kept like membership applications are (lib/membership-applications-store):
 * on the community relays, one addressable event per person and day (kind
 * 30078), signed by the site and encrypted to the site's own key, so the
 * relays never see who was at the hub. The `t` tag (`hub-checkin:<day>`)
 * only says which day, to find them again.
 */

import { createHash } from "crypto"
import { getConversationKey, encrypt, decrypt } from "nostr-tools/nip44"

import { publishAsSite, queryRelays, siteIdentity } from "./nostr-server"
import { personKey, type HubPerson } from "./hub-types"

const KIND_APP_DATA = 30078

export interface CheckIn {
  key: string
  name: string
  discordId?: string
  /** Milliseconds. */
  at: number
}

function conversation(): { pubkey: string; key: Uint8Array } {
  const id = siteIdentity()
  if (!id) throw new Error("No Nostr identity: AUTH_SECRET is not set")
  return { pubkey: id.pubkey, key: getConversationKey(id.secretKey, id.pubkey) }
}

const dayTag = (day: string) => `hub-checkin:${day}`
const hashed = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32)

const cache = new Map<string, { at: number; list: CheckIn[] }>()
const FRESH_MS = 15_000

/** Who checked in on a day ("2026-11-27"), earliest first. */
export async function checkInsOn(day: string): Promise<CheckIn[]> {
  const hit = cache.get(day)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.list
  const c = conversation()
  const events = await queryRelays({ kinds: [KIND_APP_DATA], authors: [c.pubkey], "#t": [dayTag(day)] })
  const byKey = new Map<string, CheckIn>()
  for (const e of events) {
    try {
      const x = JSON.parse(decrypt(e.content, c.key)) as CheckIn
      if (typeof x.key !== "string" || typeof x.name !== "string" || !Number.isFinite(x.at)) continue
      const prev = byKey.get(x.key)
      if (!prev || x.at < prev.at) byKey.set(x.key, { key: x.key, name: x.name.slice(0, 60), at: x.at, ...(x.discordId && /^\d{5,25}$/.test(x.discordId) ? { discordId: x.discordId } : {}) })
    } catch {}
  }
  const list = [...byKey.values()].sort((a, b) => a.at - b.at)
  cache.set(day, { at: Date.now(), list })
  return list
}

/** Record that someone is in the space today (once a day: checking in again keeps the first time). */
export async function checkIn(person: HubPerson, day: string, now = Date.now()): Promise<CheckIn> {
  const key = personKey(person)
  const existing = (await checkInsOn(day)).find((c) => c.key === key)
  // Back after checking out: here again.
  if ((await checkOutsOn(day)).get(key)) await publishCheckOut(key, day, 0, now)
  if (existing) return existing
  const entry: CheckIn = { key, name: person.name.trim().slice(0, 60), at: now, ...(person.discordId ? { discordId: person.discordId } : {}) }
  const c = conversation()
  await publishAsSite({
    kind: KIND_APP_DATA,
    created_at: Math.floor(now / 1000),
    content: encrypt(JSON.stringify(entry), c.key),
    tags: [
      ["d", `hub-checkin:${day}:${hashed(key)}`],
      ["t", dayTag(day)],
    ],
  })
  const list = cache.get(day)?.list ?? []
  cache.set(day, { at: Date.now(), list: [...list, entry] })
  return entry
}

// ── checking out ────────────────────────────────────────────────────────────

const outTag = (day: string) => `hub-checkout:${day}`
const outCache = new Map<string, { at: number; map: Map<string, number> }>()

/** Who checked out on a day: person key → when (milliseconds; 0 once they are back). Kept like check-ins are. */
export async function checkOutsOn(day: string): Promise<Map<string, number>> {
  const hit = outCache.get(day)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.map
  const c = conversation()
  const events = await queryRelays({ kinds: [KIND_APP_DATA], authors: [c.pubkey], "#t": [outTag(day)] })
  const map = new Map<string, number>()
  // One addressable event per person and day: the newest says where they stand.
  for (const e of [...events].sort((a, b) => a.created_at - b.created_at)) {
    try {
      const x = JSON.parse(decrypt(e.content, c.key)) as { key?: unknown; at?: unknown }
      if (typeof x.key === "string" && typeof x.at === "number" && Number.isFinite(x.at)) map.set(x.key, x.at)
    } catch {}
  }
  outCache.set(day, { at: Date.now(), map })
  return map
}

async function publishCheckOut(key: string, day: string, at: number, now: number) {
  const c = conversation()
  await publishAsSite({
    kind: KIND_APP_DATA,
    created_at: Math.floor(now / 1000),
    content: encrypt(JSON.stringify({ key, at }), c.key),
    tags: [
      ["d", `hub-checkout:${day}:${hashed(key)}`],
      ["t", outTag(day)],
    ],
  })
  const map = new Map(outCache.get(day)?.map ?? [])
  map.set(key, at)
  outCache.set(day, { at: Date.now(), map })
}

/** Record that someone left for the day: they no longer show under "In the space" (until they come in again). */
export async function checkOut(person: HubPerson, day: string, now = Date.now()): Promise<void> {
  await publishCheckOut(personKey(person), day, now, now)
}
