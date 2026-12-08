/**
 * Who came to the hub today, as the door server (door.commonshub.brussels)
 * knows it: everyone the door let in since midnight in Brussels, from its
 * public log (/log.json), with their Discord avatar when its home page shows
 * one. For the member dashboard, after a member opens the door.
 */

import { readTierJson } from "./dataset"
import { DOOR_URL } from "./door-link"

export interface DoorVisitor {
  name: string
  /** Their Discord id, when the door knows it (a member who opened it). */
  discordId?: string
  /** Milliseconds: when the door first let them in today. */
  arrivedAt: number
  /** Milliseconds: when the door last let them in today. */
  lastSeenAt?: number
  avatar: string | null
  /** In with a link someone gave them (a guest pass, a room booking), not as a member. */
  guest: boolean
  /**
   * Where tapping them goes (a member, not the viewer themselves): their profile on the site, with
   * a button to message them on Discord: /members/<username>, or /members/<Discord id> for a member
   * without a profile yet.
   */
  profileUrl?: string
}

/** A member's Discord profile, with its "Message" button: on a phone, the Discord app opens it. */
export const discordProfileUrl = (userId: string) => `https://discord.com/users/${userId}`

export interface DoorLogEntry {
  timestamp: string
  status?: string
  name?: string
  method?: string
  userId?: string
  username?: string
  reason?: string
}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" })

/** Discord avatars on the door's home page, by Discord user id. */
export function avatarsFromHome(html: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of html.matchAll(/https:\/\/cdn\.discordapp\.com\/avatars\/(\d+)\/([\w-]+)\.(?:webp|png|jpg|gif)/g)) out.set(m[1], `https://cdn.discordapp.com/avatars/${m[1]}/${m[2]}.png?size=96`)
  return out
}

/**
 * Today's visitors, first arrival first, each once. The member who just
 * opened from the website is logged under their username by a signed link:
 * `me` lets them show with their own avatar.
 */
export function todaysVisitors(log: DoorLogEntry[], avatars: Map<string, string>, now: Date, me?: { username: string; avatar: string | null }, profiles: Map<string, string> = new Map()): DoorVisitor[] {
  const today = day(now.getTime())
  const byKey = new Map<string, DoorVisitor>()
  // Opening from the website logs only a username, no Discord id: find it by that username,
  // from the door's other entries or the community's list, so the member shows once.
  const isId = (id?: string) => !!id && /^\d{5,25}$/.test(id)
  const idByUsername = new Map<string, string>()
  for (const [id, username] of profiles) idByUsername.set(username.toLowerCase(), id)
  for (const e of log) if (isId(e.userId) && e.username) idByUsername.set(e.username.toLowerCase(), e.userId!)
  for (const raw of log) {
    const member = raw.method !== "signature" || /member/i.test(raw.reason ?? "")
    const e = isId(raw.userId) || !member ? raw : { ...raw, userId: idByUsername.get((raw.username || raw.name || "").trim().toLowerCase()) ?? raw.userId }
    const at = Date.parse(e.timestamp)
    const name = (e.name || e.username || "").trim()
    if (e.status !== "granted" || !name || !Number.isFinite(at) || day(at) !== today || /^token user$/i.test(name)) continue
    const isMe = !!me && (name === me.username || e.username === me.username)
    const key = e.userId || (isMe ? `me` : name.toLowerCase())
    const seen = byKey.get(key)
    if (seen) {
      seen.lastSeenAt = Math.max(seen.lastSeenAt ?? seen.arrivedAt, at)
      continue
    }
    const viaLink = e.method === "signature"
    byKey.set(key, {
      name,
      ...(e.userId && /^\d{5,25}$/.test(e.userId) ? { discordId: e.userId } : {}),
      arrivedAt: at,
      avatar: (e.userId && avatars.get(e.userId)) || (isMe ? me!.avatar : null),
      guest: viaLink && !isMe && !/member/i.test(e.reason ?? ""),
      ...(e.userId && /^\d{5,25}$/.test(e.userId) && !isMe && !(viaLink && !/member/i.test(e.reason ?? "")) ? { profileUrl: `/members/${encodeURIComponent(profiles.get(e.userId) ?? e.userId)}` } : {}),
    })
  }
  return [...byKey.values()].sort((a, b) => a.arrivedAt - b.arrivedAt)
}

export async function loadDoorVisitors(me?: { username: string; avatar: string | null }, now = new Date()): Promise<DoorVisitor[]> {
  const get = (path: string) => fetch(`${DOOR_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(5000) })
  const [log, home] = await Promise.all([
    get("/log.json")
      .then((r) => r.json() as Promise<{ granted?: DoorLogEntry[] }>)
      .catch(() => ({ granted: [] })),
    get("/")
      .then((r) => r.text())
      .catch(() => ""),
  ])
  // The log is oldest first; the first entry of the day is the arrival.
  const sorted = [...(log.granted ?? [])].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  return todaysVisitors(sorted, avatarsFromHome(home), now, me, memberProfiles())
}

/** The members with a profile on the site, by Discord id: their username (/members/<username>). */
function memberProfiles(): Map<string, string> {
  const list = readTierJson<{ contributors?: Array<{ id?: string; username?: string; profile?: { username?: string } }> }>("public", "contributors.json")?.contributors ?? []
  return new Map(list.flatMap((c) => (c.id && (c.profile?.username ?? c.username) ? [[c.id, (c.profile?.username ?? c.username)!] as [string, string]] : [])))
}
