import type { Metadata } from "next"
import Link from "next/link"
import Stripe from "stripe"

import { ForgetTshirtOrder } from "@/components/tshirt/tshirt-order"
import { TSHIRT } from "@/lib/tshirt"
import { notifyHubOnce, orderStands } from "@/lib/tshirt-order-email"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Thank you | The Commons Hub T-shirt | Commons Hub Brussels",
  robots: { index: false },
}

const eur = (cents: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR" }).format(cents / 100)

/** Where Stripe sends a T-shirt buyer after paying: what they ordered, and when to pick it up. The Hub gets the order by email. */
export default async function TshirtThanksPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id: sessionId } = await searchParams
  const key = process.env.STRIPE_SECRET_KEY
  let session: Stripe.Checkout.Session | null = null
  if (sessionId && /^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId) && key) {
    const stripe = new Stripe(key)
    session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
    if (session && orderStands(session)) await notifyHubOnce(stripe, session).catch((error) => console.error("[tshirt] notifying the Hub failed:", error))
  }
  const ok = session && orderStands(session)

  return (
    <div className="mx-auto max-w-lg px-4 pb-10 pt-6">
      {ok && session ? (
        <>
          <ForgetTshirtOrder />
          <div className="text-4xl">👕</div>
          <h1 className="mt-2 text-2xl font-bold text-foreground">Thank you for your order!</h1>
          <p className="mt-2 text-foreground">{session.metadata?.order}</p>
          <p className="mt-1 text-muted-foreground">
            {eur(session.amount_total ?? 0)} {session.payment_status === "paid" ? "paid" : "by SEPA debit: the order is confirmed once it clears"}.
          </p>
          <p className="mt-4 rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground">
            Pick your shirts up at {TSHIRT.pickup}. We write to {session.customer_details?.email ?? "you"} when they are ready
            {session.metadata?.batch === "next" ? " (they are in the next batch)" : " (first batch, before Christmas)"}.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold text-foreground">Thank you!</h1>
          <p className="mt-1 text-muted-foreground">We could not find this order. If you paid, it went through: write to {TSHIRT.channel} on Discord or hello@commonshub.brussels if anything is missing.</p>
        </>
      )}
      <Link href="/tshirt" className="mt-8 inline-block text-sm text-muted-foreground underline-offset-2 hover:underline">
        ← Back to the T-shirt
      </Link>
    </div>
  )
}
