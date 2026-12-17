/**
 * The patrons: the people and companies whose money opened the Commons Hub
 * in 2024, and keeps it going, as interest-free loans or as donations.
 *
 * For the loans, who and how much comes from the debt ledger (lib/debt.ts, the stewards'
 * sheet behind /debt): every mint marked "Initial funding" (2024) or
 * "Interest-free loan" (later loans). Nothing is copied
 * here, so the page always adds up to the ledger. What the ledger does not
 * hold, a face and a link, is in PATRON_PROFILES, by the name the ledger uses.
 */

import type { DebtLedger } from "./debt"

/** A patron comes in at one of three levels: the highest one their contribution reaches. */
export const PATRON_TIERS = [10_000, 5_000, 2_000] as const
export type PatronTier = (typeof PATRON_TIERS)[number]

/** How the ledger marks money lent to the hub: "Initial funding" in 2024, "Interest-free loan" since. */
export const LOAN = /^(initial funding|interest-free loan)\b/i

export interface PatronProfile {
  /** The name to show, when it is not the ledger's. */
  name?: string
  /** A photo or a logo, under /public. */
  photo?: string
  /** The photo is a logo: shown whole, not cropped to a face. */
  logo?: boolean
  /** Their LinkedIn profile, or their own or their company's site. */
  url?: string
}

/** By the holder's name in the ledger. */
export const PATRON_PROFILES: Record<string, PatronProfile> = {
  Xavier: { name: "Xavier Damman", photo: "/images/patrons/xavier.jpg", url: "https://www.linkedin.com/in/xavierdamman" },
  Baudouin: { name: "Baudouin Dubuisson", url: "https://www.linkedin.com/in/baudouin-dubuisson-1a5533135" },
  Jonas: { name: "Jonas Boury", photo: "/images/patrons/jonas.jpg", url: "https://www.linkedin.com/in/jonasboury" },
  Friedger: { name: "Friedger Müffke", photo: "/images/patrons/friedger.jpg", url: "https://friedger.de" },
  Daniel: { name: "Daniel Sum", photo: "/images/patrons/daniel.jpg", url: "https://www.linkedin.com/in/danielsum" },
  Thoralf: { name: "Thoralf Gutierrez", photo: "/images/patrons/thoralf.jpg", url: "https://www.linkedin.com/in/thoralfgutierrez" },
  "Timothée": { name: "Timothée Brès", photo: "/images/patrons/timothee.jpg", url: "https://www.linkedin.com/in/timothee-bres" },
  Kris: { name: "Kris Decoodt", photo: "/images/patrons/kris.jpg", url: "https://www.linkedin.com/in/krisdecoodt" },
  "Kévin": { name: "Kevin Sundar Raj", photo: "/images/patrons/kevin.jpg", url: "https://www.linkedin.com/in/kevin-sundar-raj-92261b33" },
  Vincent: { name: "Vincent Truyens", photo: "/images/patrons/vincent.jpg", url: "https://www.linkedin.com/in/vincenttruyens" },
  Leen: { name: "Leen Schelfhout", photo: "/images/patrons/leen.jpg", url: "https://www.linkedin.com/in/leen-schelfhout" },
  "Jan Willems": { photo: "/images/patrons/jan-willems.jpg", url: "https://www.linkedin.com/in/jmwillems" },
  "Alain Boribon": { photo: "/images/patrons/alain.jpg", url: "https://www.linkedin.com/in/alain-boribon-02298a144/" },
  Maxim: { name: "Maxim Berge", photo: "/images/patrons/maxim.jpg", url: "https://www.linkedin.com/in/maxim-berge" },
  Bastien: { name: "Bastien Van Wylick", photo: "/images/patrons/bastien.jpg", url: "https://www.linkedin.com/in/bastien-van-wylick-90160b26/" },
}

/**
 * Those who gave rather than lent: the explicit donations of 2,000 euros or
 * more to the hub, as the bank statements name them. Kept here by hand: there
 * are few, and the books (not the debt ledger) are their record.
 */
export interface Donor extends PatronProfile {
  name: string
  amount: number
  /** The day the bank received it. */
  date: string
}

export const DONORS: Donor[] = [
  // "Donation de Reboot Democracy ASBL pour fonctionnement Citizen Spring ASBL": Agora's non-profit.
  { name: "Agora", amount: 35_000, date: "2024-10-02", photo: "/images/patrons/agora.png", url: "http://agorabelgium.be/" },
  // "Don Be Impact", paid through Solifin.
  { name: "BeImpact", amount: 2_500, date: "2024-06-13", photo: "/images/patrons/beimpact.svg", logo: true, url: "https://beimpact.org/" },
]

/**
 * In the ledger as initial funding, but a donation by the bank's record: a
 * donor, not a lender. To drop from here once the ledger is corrected.
 */
const NOT_A_LOAN = new Set(["BeImpact"])

export interface Patron extends PatronProfile {
  /** The name in the ledger. */
  ledgerName: string
  name: string
  amount: number
  tier: PatronTier
  since: string
}

export interface Patrons {
  patrons: Patron[]
  tiers: { tier: PatronTier; patrons: Patron[] }[]
  total: number
}

export function tierOf(amount: number): PatronTier | null {
  return PATRON_TIERS.find((t) => amount >= t) ?? null
}

/** The patrons from the ledger, their loans added up: the largest first, then the earliest. */
export function patronsFromLedger(ledger: Pick<DebtLedger, "transactions">, profiles: Record<string, PatronProfile> = PATRON_PROFILES): Patrons {
  const byName = new Map<string, { amount: number; since: string }>()
  for (const t of ledger.transactions) {
    if (t.type !== "MINT" || !LOAN.test(t.comment.trim()) || NOT_A_LOAN.has(t.name)) continue
    const p = byName.get(t.name)
    byName.set(t.name, { amount: (p?.amount ?? 0) + t.amount, since: p && p.since < t.date ? p.since : t.date })
  }
  const patrons: Patron[] = []
  for (const [ledgerName, { amount, since }] of byName) {
    const tier = tierOf(amount)
    if (!tier) continue
    patrons.push({ ...profiles[ledgerName], ledgerName, name: profiles[ledgerName]?.name ?? ledgerName, amount, tier, since })
  }
  patrons.sort((a, b) => b.amount - a.amount || a.since.localeCompare(b.since) || a.name.localeCompare(b.name))
  return {
    patrons,
    tiers: PATRON_TIERS.map((tier) => ({ tier, patrons: patrons.filter((p) => p.tier === tier) })),
    total: patrons.reduce((s, p) => s + p.amount, 0),
  }
}
