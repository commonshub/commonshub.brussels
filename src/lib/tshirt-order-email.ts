/**
 * Tell the Hub about a paid T-shirt order, once: the buyer lands on the
 * thank-you page after Checkout, which calls this. The Checkout Session's
 * metadata remembers that the Hub was told, so a reload sends nothing.
 */
import type Stripe from "stripe"

import settings from "@/settings/settings.json"

import { fromSite } from "./email-address"
import { TSHIRT } from "./tshirt"

const eur = (cents: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR" }).format(cents / 100)

/** Paid, or a SEPA debit on its way: either way the order stands. */
export const orderStands = (s: Stripe.Checkout.Session) => s.metadata?.kind === "tshirt" && s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "unpaid")

export function orderEmail(s: Stripe.Checkout.Session): { subject: string; text: string } {
  const c = s.customer_details
  const a = c?.address
  const address = a ? [a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ") : "—"
  return {
    subject: `T-shirt pre-order: ${c?.name ?? "someone"}, ${s.metadata?.shirts ?? "?"} shirt(s)`,
    text: [
      "A T-shirt pre-order came in through commonshub.brussels/tshirt.",
      "",
      `Shirts: ${s.metadata?.order ?? "?"}`,
      `Total: ${eur(s.amount_total ?? 0)} (VAT included)${s.payment_status === "paid" ? "" : ", SEPA debit pending"}`,
      `Batch: ${s.metadata?.batch === "next" ? "next batch" : `first batch (closes ${TSHIRT.batchCloses})`}`,
      "",
      `Name: ${c?.name ?? "—"}`,
      `Email: ${c?.email ?? "—"}`,
      `Address: ${address}`,
      "",
      `Pickup at ${TSHIRT.pickup}`,
      `Stripe: ${typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? s.id)}`,
    ].join("\n"),
  }
}

export async function notifyHubOnce(stripe: Stripe, s: Stripe.Checkout.Session): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey || !orderStands(s) || s.metadata?.hubNotified) return
  // Claimed before sending: a second tab finds it claimed. Losing a race costs one email, not none.
  await stripe.checkout.sessions.update(s.id, { metadata: { ...s.metadata, hubNotified: new Date().toISOString() } })
  const { subject, text } = orderEmail(s)
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromSite(), to: [settings.email.to], reply_to: s.customer_details?.email ? [s.customer_details.email] : undefined, subject, text }),
  })
  if (!res.ok) console.error("[tshirt] could not email the order to the Hub:", res.status, await res.text().catch(() => ""))
}
