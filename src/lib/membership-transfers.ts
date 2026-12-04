/**
 * Bank transfers that pay a membership application. The acceptance email
 * links to /membership/pay/<amount>?ref=<application id>, whose transfer
 * message is "Membership <id>". Monerium gives us each transfer with its
 * message; a transfer whose message carries an application's id pays it.
 */

import type { MoneriumOrder } from "./monerium"

export type MembershipTransfer = { ref: string; amount: number; at: number; orderId: string }

const REF = /\bmembership\W+([\w-]{6,40})\b/i

/** Incoming transfers to the hub whose message is "Membership <id>". */
export function membershipTransfers(orders: MoneriumOrder[], addresses: Set<string>): MembershipTransfer[] {
  const out: MembershipTransfer[] = []
  for (const o of orders) {
    if (o.kind !== "issue" || o.state !== "processed" || o.currency?.toLowerCase() !== "eur" || !addresses.has(o.address?.toLowerCase())) continue
    const m = o.memo?.match(REF)
    const amount = Number(o.amount)
    const at = Date.parse(o.meta?.processedAt)
    if (!m || !(amount > 0) || !Number.isFinite(at)) continue
    out.push({ ref: m[1], amount, at, orderId: o.id })
  }
  return out
}

/**
 * The application a transfer's reference is for. Banks sometimes change the
 * case of the message, so an exact match wins, then a single match ignoring
 * case; two applications matching ignoring case match neither.
 */
export function applicationFor<T extends { id: string }>(ref: string, applications: T[]): T | null {
  const exact = applications.find((a) => a.id === ref)
  if (exact) return exact
  const loose = applications.filter((a) => a.id.toLowerCase() === ref.toLowerCase())
  return loose.length === 1 ? loose[0] : null
}
