/**
 * The 2026–27 support campaign: what the hub needs (€63k of liquidity, see
 * /support) and what has come in since the update to members of 15 December
 * 2026 asked for it.
 *
 * Nothing is entered by hand:
 *  - loans: the debt ledger's "Interest-free loan" mints since the start (as on /patrons);
 *  - T-shirts: the Stripe payments of the T-shirt checkout, which carry the
 *    number of shirts in their metadata (all of them: the shirts went on sale for this);
 *  - memberships: membership payments of a year or more (€100 and up) since
 *    the start, by card or bank transfer. Monthly ones are the hub's usual income.
 * The transactions are read from the public tier: amounts and categories, no names.
 */

import type { DebtLedger } from "./debt"
import { LOAN, PATRON_PROFILES } from "./patrons"

export const CAMPAIGN = {
  /** The day the update to members went out. */
  start: "2026-12-15",
  goal: 63_000,
} as const

/** Yearly memberships start at €100; the monthly plans are below it. */
const YEARLY_MEMBERSHIP_MIN = 100

export interface CampaignTx {
  id?: string
  accountSlug?: string
  counterpartyId?: string
  type?: string
  amount?: number
  currency?: string
  timestamp?: number
  metadata?: { category?: string; product?: string; shirts?: string; excluded?: boolean } | null
  tags?: string[][]
}

export interface CampaignProgress {
  goal: number
  start: string
  loans: { name: string; amount: number }[]
  loansTotal: number
  shirts: number
  shirtsAmount: number
  memberships: number
  membershipsAmount: number
  total: number
}

/** Loans made since the start of the campaign, by lender, the largest first. */
export function campaignLoans(ledger: Pick<DebtLedger, "transactions">, start: string = CAMPAIGN.start) {
  const byName = new Map<string, number>()
  for (const t of ledger.transactions) {
    if (t.type !== "MINT" || t.date < start || !LOAN.test(t.comment.trim())) continue
    byName.set(t.name, (byName.get(t.name) ?? 0) + t.amount)
  }
  return [...byName]
    .map(([ledgerName, amount]) => ({ name: PATRON_PROFILES[ledgerName]?.name ?? ledgerName, amount }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}

const category = (t: CampaignTx) => t.metadata?.category ?? t.tags?.find((tag) => tag[0] === "category")?.[1]

/** The same payment can be in a month's file more than once (one per account it touches). */
const key = (t: CampaignTx) => `${t.id}|${t.accountSlug}|${t.counterpartyId ?? ""}|${t.amount}`

/** T-shirts sold, and the yearly memberships paid since the start. */
export function campaignSales(txs: CampaignTx[], start: string = CAMPAIGN.start) {
  const from = Date.parse(`${start}T00:00:00+01:00`) / 1000
  const seen = new Set<string>()
  let shirts = 0, shirtsAmount = 0, memberships = 0, membershipsAmount = 0
  for (const t of txs) {
    const amount = Number(t.amount)
    if (!(amount > 0) || t.metadata?.excluded || t.type === "DEBIT" || t.type === "BURN" || t.type === "INTERNAL") continue
    if (!["EUR", "EURe"].includes(t.currency ?? "EUR")) continue
    if (seen.has(key(t))) continue
    seen.add(key(t))
    if (t.metadata?.product?.startsWith("Commons Hub T-shirt")) {
      shirts += Number(t.metadata.shirts) || 0
      shirtsAmount += amount
    } else if (category(t) === "membership" && amount >= YEARLY_MEMBERSHIP_MIN && (t.timestamp ?? 0) >= from) {
      memberships += 1
      membershipsAmount += amount
    }
  }
  return { shirts, shirtsAmount, memberships, membershipsAmount }
}

export function campaignProgress(ledger: Pick<DebtLedger, "transactions">, txs: CampaignTx[]): CampaignProgress {
  const loans = campaignLoans(ledger)
  const loansTotal = loans.reduce((s, l) => s + l.amount, 0)
  const sales = campaignSales(txs)
  return {
    goal: CAMPAIGN.goal,
    start: CAMPAIGN.start,
    loans,
    loansTotal,
    ...sales,
    total: loansTotal + sales.shirtsAmount + sales.membershipsAmount,
  }
}

/** The months from the start of the campaign to now: ["2026", "12"], … */
export function campaignMonths(now = new Date(), start: string = CAMPAIGN.start): [string, string][] {
  const out: [string, string][] = []
  let [y, m] = start.split("-").map(Number)
  const endY = now.getUTCFullYear(), endM = now.getUTCMonth() + 1
  while (y < endY || (y === endY && m <= endM)) {
    out.push([String(y), String(m).padStart(2, "0")])
    if (++m > 12) (m = 1), y++
  }
  return out
}
