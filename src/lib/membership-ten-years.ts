/**
 * The ten-year membership: an individual pays once and is a member for ten
 * years. By card (a one-off Stripe Checkout, see the API route) or by bank
 * transfer, on /membership/ten-years.
 *
 * Trust comes first, as for every membership: it is for members and for
 * people whose application was accepted. An accepted applicant's payment
 * carries their application's id (client_reference_id application_<id> on
 * card, "Membership <id>" by transfer), so the existing webhook and transfer
 * matching onboard them as for any membership. Either way the Hub gets an
 * email, so a steward records the ten years (chb's members list only knows
 * Stripe and Odoo subscriptions, which can't run ten years by themselves).
 */
import type Stripe from "stripe"

import settings from "@/settings/settings.json"

import { fromSite } from "./email-address"
import { DEFAULT_TEN_YEARS, TEN_YEARS_PRICES } from "./membership-application"

export const TEN_YEARS = {
  years: 10,
  kind: "membership-10y",
} as const

/** One of the three amounts (€1,000, €1,500, €2,000) from a link or a form, else the regular one. */
export function tenYearsPrice(raw: unknown): (typeof TEN_YEARS_PRICES)[number] {
  return TEN_YEARS_PRICES.find((p) => String(p.amount) === String(raw)) ?? TEN_YEARS_PRICES.find((p) => p.amount === DEFAULT_TEN_YEARS)!
}

/** What it comes to per month, rounded to the euro: "about €8 a month". */
export const perMonth = (amount: number) => Math.round(amount / (TEN_YEARS.years * 12))

/** The day the membership ends: ten years after `from`, in Brussels. */
export function tenYearsUntil(from = new Date()): string {
  const d = new Date(from)
  d.setUTCFullYear(d.getUTCFullYear() + TEN_YEARS.years)
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })
}

/** An application id as it comes in a link: the same shape the transfer matching accepts. */
export const cleanRef = (raw: unknown): string | null => (typeof raw === "string" && /^[\w-]{6,40}$/.test(raw) ? raw : null)

/** The transfer's message: the application's id when we have one, so the transfer is matched to it. */
export const transferMessage = (ref: string | null) => (ref ? `Membership ${ref}` : "Membership 10 years")

export function checkoutParams({ origin, amount, ref, discordId }: { origin: string; amount: number; ref: string | null; discordId?: string | null }): Stripe.Checkout.SessionCreateParams {
  const price = tenYearsPrice(amount)
  const metadata = { kind: TEN_YEARS.kind, years: String(TEN_YEARS.years), level: price.label, ...(ref ? { application: ref } : {}), ...(discordId ? { discordId } : {}) }
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: price.amount * 100,
          product_data: { name: "Commons Hub membership: ten years", description: `Individual membership of the Commons Hub Brussels for ${TEN_YEARS.years} years, paid once.` },
        },
      },
    ],
    // The existing membership webhook onboards an accepted applicant by this reference.
    ...(ref ? { client_reference_id: `application_${ref}` } : {}),
    billing_address_collection: "required",
    customer_creation: "always",
    metadata,
    payment_intent_data: { description: "Commons Hub membership: ten years", metadata },
    success_url: `${origin}/membership/ten-years/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/membership/ten-years?amount=${price.amount}${ref ? `&ref=${encodeURIComponent(ref)}` : ""}`,
  }
}

/** Paid, or a SEPA debit on its way. */
export const tenYearsPaid = (s: Stripe.Checkout.Session) => s.metadata?.kind === TEN_YEARS.kind && s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "unpaid")

export function hubEmail(s: Stripe.Checkout.Session, now = new Date()): { subject: string; text: string } {
  const c = s.customer_details
  return {
    subject: `Ten-year membership: ${c?.name ?? "someone"}`,
    text: [
      "Someone paid the ten-year membership on commonshub.brussels/membership/ten-years.",
      "",
      `Name: ${c?.name ?? "—"}`,
      `Email: ${c?.email ?? "—"}`,
      `Paid: €${((s.amount_total ?? 0) / 100).toFixed(2)}${s.metadata?.level ? ` (${s.metadata.level.toLowerCase()})` : ""}${s.payment_status === "paid" ? "" : ", SEPA debit pending"}`,
      `Member until: ${tenYearsUntil(now)}`,
      s.metadata?.application ? `Application: ${s.metadata.application} (onboarded like any paid membership)` : "No application: check they are a member or were accepted.",
      s.metadata?.discordId ? `Discord: ${s.metadata.discordId}` : "",
      "",
      "To do: record the ten years (Odoo), and cancel any monthly or yearly subscription they still have, so they aren't charged twice.",
      `Stripe: ${typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? s.id)}`,
    ]
      .filter((l, i, all) => l !== "" || all[i - 1] !== "")
      .join("\n"),
  }
}

/** Tell the Hub once: the session's metadata remembers it was told, so reloading the thank-you page sends nothing. */
export async function notifyHubOnce(stripe: Stripe, s: Stripe.Checkout.Session): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey || !tenYearsPaid(s) || s.metadata?.hubNotified) return
  await stripe.checkout.sessions.update(s.id, { metadata: { ...s.metadata, hubNotified: new Date().toISOString() } })
  const { subject, text } = hubEmail(s)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromSite(), to: [settings.email.to], reply_to: s.customer_details?.email ? [s.customer_details.email] : undefined, subject, text }),
  })
  if (!res.ok) console.error("[ten-years] could not email the Hub:", res.status, await res.text().catch(() => ""))
}
