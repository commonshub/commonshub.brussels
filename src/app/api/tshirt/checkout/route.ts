import { NextResponse } from "next/server"
import Stripe from "stripe"

import { publicOrigin } from "@/lib/public-origin"
import { batchClosed, orderSummary, parseOrder, shirtCount, TSHIRT } from "@/lib/tshirt"

export const dynamic = "force-dynamic"

/**
 * Pay for a T-shirt pre-order by card (or whatever Checkout offers: Bancontact,
 * SEPA). The price comes from lib/tshirt.ts, the browser only says which shirts.
 * Stripe asks for the name, email and billing address (for the invoice), so
 * the page doesn't. The order is in the metadata for the Hub and for chb.
 */
export async function POST(request: Request) {
  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey) return NextResponse.json({ error: "Online payment is not configured" }, { status: 503 })

  let body: { items?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }
  let lines
  try {
    lines = parseOrder(body.items)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid order" }, { status: 400 })
  }

  const order = orderSummary(lines)
  const description = `${TSHIRT.name} (${shirtCount(lines)})`
  const metadata = { kind: "tshirt", order: order.slice(0, 450), shirts: String(shirtCount(lines)), batch: batchClosed() ? "next" : TSHIRT.batchCloses }
  const origin = publicOrigin(request)
  try {
    const session = await new Stripe(secretKey).checkout.sessions.create({
      mode: "payment",
      line_items: lines.map((l) => ({
        quantity: l.quantity,
        price_data: {
          currency: "eur",
          unit_amount: Math.round(TSHIRT.unitPrice * 100),
          product_data: { name: `${TSHIRT.name}: ${l.colour}, ${l.size}`, description: `Recycled cotton, VAT included. Pickup at the Hub.` },
        },
      })),
      billing_address_collection: "required",
      metadata,
      payment_intent_data: { description, metadata },
      success_url: `${origin}/tshirt/thanks?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/tshirt`,
    })
    return NextResponse.json({ url: session.url })
  } catch (error) {
    console.error("[tshirt] could not create a checkout session:", error)
    if (error instanceof Stripe.errors.StripePermissionError || error instanceof Stripe.errors.StripeAuthenticationError) {
      return NextResponse.json({ error: "Card payments are unavailable right now. Please email hello@commonshub.brussels to order." }, { status: 503 })
    }
    return NextResponse.json({ error: "Could not start the payment" }, { status: 502 })
  }
}
