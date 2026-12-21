/**
 * Who pays the member price (30% off) for a room or coworking paid in euros (Xavier, 2026-12-21):
 * a member, a contact of a member organisation, or a booking invoiced to a member organisation.
 *
 * The bot knows Discord members (and gives test users the member price); the website knows the
 * rest from chb's members list, and says so to the bot with `memberPrice: true`.
 *
 * The members list the website reads holds no Odoo ids: an organisation invoiced is a member's
 * when it is named like a current member organisation, or its email address pays a membership.
 */

import { readMembers } from "./member-plan"
import { memberIdForEmail } from "./membership"
import type { Member } from "@/types/members"

const CURRENT: Member["status"][] = ["active", "trialing", "grace", "past_due"]

/** Whether this address pays a current membership, or is a member organisation's contact (as lib/member-activation's isMemberEmail, without its Discord imports). */
const isMemberEmail = (hash: string | null, members: Member[]) =>
  !!hash && members.some((m) => CURRENT.includes(m.status) && (m.accounts?.emailHash === hash || !!m.accounts?.contactEmailHashes?.includes(hash)))

/** "Steward-Owned asbl." → "steward owned": case, accents, punctuation and legal forms ignored. */
export function orgKey(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(asbl|vzw|aisbl|ivzw|srl|bv|sprl|bvba|sa|nv|scrl|cvba|sc|cv|vof|snc|ltd|gmbh|inc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Whether the person (by their email address) is a member, or a contact of a member organisation. */
export async function personPaysMemberPrice(email: string | null | undefined, members = readMembers() ?? []): Promise<boolean> {
  if (!email) return false
  if (isMemberEmail(memberIdForEmail(email), members)) return true
  // Loaded when needed: it brings the applications store (and nostr) with it.
  const { membershipStanding } = await import("./membership-standing")
  const standing = await membershipStanding({ email }).catch(() => null)
  return standing?.state === "member"
}

/** Whether the organisation invoiced is a current member organisation. */
export function orgPaysMemberPrice(org: { name?: string | null; email?: string | null } | null | undefined, members = readMembers() ?? []): boolean {
  if (!org) return false
  const key = orgKey(org.name)
  if (key && members.some((m) => CURRENT.includes(m.status) && orgKey(m.organizationName) === key)) return true
  return isMemberEmail(memberIdForEmail(org.email), members)
}
