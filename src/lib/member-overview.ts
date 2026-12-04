/**
 * Who already pays a membership, and how much: counts only, no names, for
 * the reminder to pay ("join the 63 members who already…"). Amounts are
 * rounded to whole euros (a yearly €99.96 is €100).
 */

import type { Member } from "@/types/members"

export type MemberGroup = { amount: number; interval: "month" | "year"; organisation: boolean; count: number }
export type MemberOverview = { total: number; groups: MemberGroup[] }

const PAYING = new Set(["active", "grace", "trialing", "past_due"])

export function memberOverview(members: Member[]): MemberOverview {
  const groups = new Map<string, MemberGroup>()
  let total = 0
  for (const m of members) {
    if (!PAYING.has(m.status)) continue
    const amount = Math.round(m.amount.value)
    if (!(amount > 0)) continue
    total++
    const organisation = !!m.isOrganization
    const key = `${m.interval}-${amount}-${organisation}`
    const g = groups.get(key) ?? { amount, interval: m.interval, organisation, count: 0 }
    g.count++
    groups.set(key, g)
  }
  // People first, then organisations; monthly before yearly; cheapest first.
  const order = (g: MemberGroup) => [g.organisation ? 1 : 0, g.interval === "month" ? 0 : 1, g.amount]
  const sorted = [...groups.values()].sort((a, b) => {
    const x = order(a), y = order(b)
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
  })
  return { total, groups: sorted }
}

/** "37 people pay €10 a month", "1 organisation pays €200 a year". */
export const groupLine = (g: MemberGroup) =>
  `${g.count} ${g.organisation ? (g.count === 1 ? "organisation pays" : "organisations pay") : g.count === 1 ? "person pays" : "people pay"} €${g.amount} a ${g.interval}`
