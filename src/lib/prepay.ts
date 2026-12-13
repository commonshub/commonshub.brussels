/**
 * Prepaid room credit for 2027 (/prepay): pay now, at a discount that grows
 * with the amount, and use the credit for room bookings in 2027.
 *
 * VAT is charged when the credit is used, not when it is bought: the credit
 * pays a booking's price before VAT, and the 21% is invoiced with the booking.
 * So the prepayment itself carries no VAT.
 *
 * By card (a one-off Stripe Checkout) or by bank transfer. Either way the Hub
 * is told, so a steward records the credit (nothing tracks it automatically
 * yet).
 */
import type Stripe from "stripe"

import settings from "@/settings/settings.json"

import { fromSite } from "./email-address"

export const PREPAY = {
  year: 2027,
  kind: "room-credit-2027",
  /** The amounts offered as buttons, in credit. */
  presets: [500, 1000, 2500, 5000],
  /** The smallest amount of credit: every prepayment gets a discount. */
  min: 500,
  /** The largest by card or through the form; more by writing to us. */
  max: 50000,
  /** From this much credit, this discount. Highest first. */
  tiers: [
    { from: 5000, discount: 0.2 },
    { from: 2500, discount: 0.15 },
    { from: 1000, discount: 0.1 },
    { from: 500, discount: 0.05 },
  ],
} as const

export type PrepayQuote = { credit: number; discount: number; price: number; saved: number }

/** A credit amount from a link or a form: whole euros between the minimum and the maximum, else null. */
export function cleanCredit(raw: unknown): number | null {
  const n = Number(String(raw ?? "").replace(/[€\s,]/g, ""))
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < PREPAY.min || n > PREPAY.max) return null
  return n
}

export const discountFor = (credit: number) => PREPAY.tiers.find((t) => credit >= t.from)?.discount ?? 0

/** What a credit costs: the discount for its tier, the price rounded to the cent. */
export function prepayQuote(credit: number): PrepayQuote {
  const discount = discountFor(credit)
  const price = Math.round(credit * (1 - discount) * 100) / 100
  return { credit, discount, price, saved: Math.round((credit - price) * 100) / 100 }
}

/** The transfer's message; we ask people to add their name or organisation. */
export const transferMessage = (credit: number) => `Room credit ${PREPAY.year} ${credit}`

export function checkoutParams({ origin, credit, discordId }: { origin: string; credit: number; discordId?: string | null }): Stripe.Checkout.SessionCreateParams {
  const q = prepayQuote(credit)
  const metadata = { kind: PREPAY.kind, credit: String(q.credit), discount: String(q.discount), ...(discordId ? { discordId } : {}) }
  const name = `Commons Hub room credit ${PREPAY.year}: €${q.credit.toLocaleString("en-GB")}`
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: Math.round(q.price * 100),
          product_data: {
            name,
            description: `€${q.credit.toLocaleString("en-GB")} of credit for room bookings in ${PREPAY.year}, ${Math.round(q.discount * 100)}% off. VAT is charged when the credit is used.`,
          },
        },
      },
    ],
    billing_address_collection: "required",
    customer_creation: "always",
    tax_id_collection: { enabled: true },
    metadata,
    payment_intent_data: { description: name, metadata },
    success_url: `${origin}/prepay/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/prepay?credit=${q.credit}`,
  }
}

/** Paid, or a SEPA debit on its way. */
export const prepayPaid = (s: Stripe.Checkout.Session) => s.metadata?.kind === PREPAY.kind && s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "unpaid")

export function hubEmail(s: Stripe.Checkout.Session): { subject: string; text: string } {
  const c = s.customer_details
  const credit = Number(s.metadata?.credit ?? 0)
  const who = c?.name || "someone"
  return {
    subject: `Room credit ${PREPAY.year}: €${credit.toLocaleString("en-GB")} for ${who}`,
    text: [
      `Someone prepaid room credit for ${PREPAY.year} on commonshub.brussels/prepay.`,
      "",
      `Name: ${c?.name ?? "—"}`,
      ...(c?.tax_ids ?? []).map((t) => `VAT number: ${t.value}`),
      `Email: ${c?.email ?? "—"}`,
      `Credit: €${credit.toLocaleString("en-GB")} (${Math.round(Number(s.metadata?.discount ?? 0) * 100)}% off)`,
      `Paid: €${((s.amount_total ?? 0) / 100).toFixed(2)}, no VAT${s.payment_status === "paid" ? "" : ", SEPA debit pending"}`,
      s.metadata?.discordId ? `Discord: ${s.metadata.discordId}` : null,
      "",
      `To do: record the credit (Odoo), and deduct their room bookings in ${PREPAY.year} from it, invoicing only the 21% VAT.`,
      `Stripe: ${typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? s.id)}`,
    ]
      .filter((l) => l !== null)
      .join("\n"),
  }
}

/** Tell the Hub once: the session's metadata remembers it was told, so reloading the thank-you page sends nothing. */
export async function notifyHubOnce(stripe: Stripe, s: Stripe.Checkout.Session): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey || !prepayPaid(s) || s.metadata?.hubNotified) return
  await stripe.checkout.sessions.update(s.id, { metadata: { ...s.metadata, hubNotified: new Date().toISOString() } })
  const { subject, text } = hubEmail(s)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromSite(), to: [settings.email.to], reply_to: s.customer_details?.email ? [s.customer_details.email] : undefined, subject, text }),
  })
  if (!res.ok) console.error("[prepay] could not email the Hub:", res.status, await res.text().catch(() => ""))
}
