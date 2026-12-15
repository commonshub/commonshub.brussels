/**
 * Updates to members: a letter from the stewards, at /members/updates/<YYYYMM>,
 * for members only (and the contacts of member organisations). The text lives
 * in src/content/member-updates/<slug>.ts, never under public/: it is only
 * served by the page, after the check below.
 *
 * The dashboard links to the latest one until it is dismissed (its title in
 * bold until it is read). Read and dismissed are kept in a cookie on the
 * device, the site stores nothing about who read what.
 */

import { auth } from "@/auth"
import { isMember } from "@/lib/admin-check"
import { isMemberEmail } from "@/lib/member-activation"
import { memberIdForEmail } from "@/lib/membership"
import { membershipStanding } from "@/lib/membership-standing"
import type { UpdateState } from "@/lib/member-updates-cookie"
import update202612 from "@/content/member-updates/202612"

export { UPDATES_COOKIE, parseUpdatesCookie, type UpdateState } from "@/lib/member-updates-cookie"

export interface MemberUpdate {
  /** YYYYMM: its address, /members/updates/<slug>. */
  slug: string
  title: string
  /** YYYY-MM-DD */
  date: string
  /** One line for the dashboard. */
  summary: string
}

/** Newest first. */
export const MEMBER_UPDATES: MemberUpdate[] = [
  {
    slug: "202612",
    title: "The Commons Hub 2026 year in review + the community needs you!",
    date: "2026-12-15",
    summary: "Where we stand after a difficult year, how you can help, and what's on the horizon for 2027.",
  },
]

export const findMemberUpdate = (slug: string) => MEMBER_UPDATES.find((u) => u.slug === slug) ?? null

/** The texts (markdown), by slug: bundled with the code, never served as files. */
const TEXTS: Record<string, string> = { "202612": update202612 }

/** The update's text (markdown), or null. */
export const memberUpdateMarkdown = (slug: string): string | null => TEXTS[slug] ?? null

/** The update to show on the dashboard: the latest one, unless it was dismissed. */
export function dashboardUpdate(states: Record<string, UpdateState>): { update: MemberUpdate; unread: boolean } | null {
  const latest = MEMBER_UPDATES[0]
  if (!latest || states[latest.slug] === "dismissed") return null
  return { update: latest, unread: states[latest.slug] !== "read" }
}

/** Whether this person may read updates to members: a member, or a contact of a member organisation. */
export async function mayReadMemberUpdates(user: { email?: string | null; discordId?: string | null } | null | undefined): Promise<boolean> {
  if (!user) return false
  if (user.discordId && (await isMember())) return true
  if (isMemberEmail(memberIdForEmail(user.email))) return true
  const standing = await membershipStanding({ email: user.email, discordId: user.discordId }).catch(() => null)
  return standing?.state === "member"
}

/** The signed-in user, if they may read updates to members. */
export async function memberUpdatesReader() {
  const session = await auth()
  const user = session?.user as { email?: string | null; discordId?: string | null; name?: string | null } | undefined
  return { signedIn: !!user, allowed: await mayReadMemberUpdates(user) }
}
