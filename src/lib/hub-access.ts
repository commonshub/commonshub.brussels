/**
 * Who is using "Today at the Commons Hub", and what they may do:
 *
 * - the hub's paired tablet (lib/tablet-trust): sees names, and acts for
 *   whoever is standing at it (they pick themselves, or type a guest's name);
 * - a member signed in (/today): sees names, and every action is theirs;
 * - anyone else: sees what is on and how many people are in, and does nothing.
 */

import { auth } from "@/auth"

import { isMember } from "./admin-check"
import { lookupMember } from "./day-data"
import type { HubPerson, HubToday } from "./hub-types"
import { membershipStanding } from "./membership-standing"
import { isTrusted, trustCookieOf } from "./tablet-trust"

export interface HubAccess {
  /** Names shown, actions allowed. */
  trusted: boolean
  tablet: boolean
  /** The member signed in, on /today. */
  me?: NonNullable<HubToday["me"]>
}

/** The signed-in member as a hub person, or undefined (not signed in, not a member). */
export async function signedInMember(): Promise<HubAccess["me"]> {
  const session = await auth()
  const user = session?.user
  if (!user) return undefined
  const discordMember = !!user.discordId && (await isMember())
  const emailMember = !user.discordId && !!user.email && !user.testMode && (await membershipStanding({ email: user.email })).state === "member"
  if (!discordMember && !emailMember) return undefined
  const name = (user.name || user.username || "A member").slice(0, 60)
  const avatar = user.discordId && user.avatar ? `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=256` : null
  return user.discordId ? { discordId: user.discordId, name, avatar } : { name, avatar }
}

export async function hubAccess(request: Request): Promise<HubAccess> {
  if (isTrusted(trustCookieOf(request))) return { trusted: true, tablet: true }
  const me = await signedInMember()
  return me ? { trusted: true, tablet: false, me } : { trusted: false, tablet: false }
}

const cleanName = (s: unknown) => (typeof s === "string" ? s.replace(/[<>@#\n\r\t`*_~|]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) : "")

/**
 * A person the tablet sent ({discordId, name} picked from the list, or a
 * typed {name}): a Discord member is looked up, so the name is theirs and not
 * whatever was sent.
 */
export async function personFrom(input: unknown): Promise<HubPerson | null> {
  if (!input || typeof input !== "object") return null
  const { discordId, name } = input as { discordId?: unknown; name?: unknown }
  if (typeof discordId === "string" && /^\d{5,25}$/.test(discordId)) {
    const m = await lookupMember(discordId).catch(() => null)
    const n = cleanName(m?.name) || cleanName(name)
    return n ? { discordId, name: n } : null
  }
  const n = cleanName(name)
  return n.length >= 2 ? { name: n } : null
}

export async function peopleFrom(input: unknown, max = 8): Promise<HubPerson[]> {
  if (!Array.isArray(input)) return []
  const people = (await Promise.all(input.slice(0, max).map(personFrom))).filter((p): p is HubPerson => !!p)
  const seen = new Set<string>()
  return people.filter((p) => {
    const k = p.discordId ?? p.name.toLowerCase()
    return seen.has(k) ? false : (seen.add(k), true)
  })
}
