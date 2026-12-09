/**
 * Who is in the space today, as devices said it: someone checks in on the hub's tablet or on
 * /today (who came in with someone else: the door only knows who opened it), and checks out.
 *
 * Each is an app data event (kind 30078, lib/hub-events) signed on the device and encrypted to
 * the site's key (NIP-44), so the relays never read who was at the hub. The `t` tag
 * (`hub-checkin:<day>`) only says which day, to find them again. Counted only from a key the
 * site vouches for (lib/nostr-trust), or the site's own (check-ins from before devices signed).
 */

import { getConversationKey, decrypt } from "nostr-tools/nip44"

import { queryRelays, siteIdentity } from "./nostr-server"
import { checkInTag, checkOutTag, KIND_APP_DATA, type CheckIn } from "./hub-events"
import { trustedKeys } from "./nostr-trust"

export type { CheckIn } from "./hub-events"

/** A check-in, with when they last checked in (after a check-out, they're back). */
export type DayCheckIn = CheckIn & { lastAt: number }

const cache = new Map<string, { at: number; list: DayCheckIn[] }>()
const outCache = new Map<string, { at: number; map: Map<string, number> }>()
const FRESH_MS = 15_000

/** The day's events of one kind (`t`), from trusted keys, decrypted, oldest first. */
async function read<T>(t: string): Promise<Array<{ at: number; x: T }>> {
  const site = siteIdentity()
  if (!site) throw new Error("No Nostr identity: AUTH_SECRET is not set")
  const [events, trusted] = await Promise.all([queryRelays({ kinds: [KIND_APP_DATA], "#t": [t], limit: 1000 }), trustedKeys().catch(() => new Set<string>())])
  const keys = new Map<string, Uint8Array>()
  const out: Array<{ at: number; x: T }> = []
  for (const e of [...events].sort((a, b) => a.created_at - b.created_at)) {
    if (e.pubkey !== site.pubkey && !trusted.has(e.pubkey)) continue
    try {
      let key = keys.get(e.pubkey)
      if (!key) keys.set(e.pubkey, (key = getConversationKey(site.secretKey, e.pubkey)))
      out.push({ at: e.created_at * 1000, x: JSON.parse(decrypt(e.content, key)) as T })
    } catch {}
  }
  return out
}

/** Who checked in on a day ("2026-11-27"), earliest first: each person once, at their first check-in. */
export async function checkInsOn(day: string): Promise<DayCheckIn[]> {
  const hit = cache.get(day)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.list
  const byKey = new Map<string, DayCheckIn>()
  for (const { x } of await read<CheckIn>(checkInTag(day))) {
    if (typeof x.key !== "string" || typeof x.name !== "string" || !Number.isFinite(x.at)) continue
    const prev = byKey.get(x.key)
    const entry: DayCheckIn = { key: x.key, name: x.name.slice(0, 60), at: x.at, lastAt: x.at, ...(x.discordId && /^\d{5,25}$/.test(x.discordId) ? { discordId: x.discordId } : {}) }
    byKey.set(x.key, prev ? { ...prev, at: Math.min(prev.at, x.at), lastAt: Math.max(prev.lastAt, x.at) } : entry)
  }
  const list = [...byKey.values()].sort((a, b) => a.at - b.at)
  cache.set(day, { at: Date.now(), list })
  return list
}

/** Who checked out on a day: person key → when (milliseconds; 0 once they are back). The newest says where they stand. */
export async function checkOutsOn(day: string): Promise<Map<string, number>> {
  const hit = outCache.get(day)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.map
  const map = new Map<string, number>()
  for (const { x } of await read<{ key?: unknown; at?: unknown }>(checkOutTag(day))) if (typeof x.key === "string" && typeof x.at === "number" && Number.isFinite(x.at)) map.set(x.key, x.at)
  outCache.set(day, { at: Date.now(), map })
  return map
}
