import type { Metadata } from "next"
import Link from "next/link"
import Stripe from "stripe"

import { notifyHubOnce, PREPAY, prepayPaid } from "@/lib/prepay"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: `Thank you | Room credit ${PREPAY.year} | Commons Hub Brussels`,
  robots: { index: false },
}

/** Where Stripe sends someone after prepaying room credit. The Hub gets an email, once. */
export default async function PrepayThanksPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id: sessionId } = await searchParams
  const key = process.env.STRIPE_SECRET_KEY
  let session: Stripe.Checkout.Session | null = null
  if (sessionId && /^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId) && key) {
    const stripe = new Stripe(key)
    session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
    if (session && prepayPaid(session)) await notifyHubOnce(stripe, session).catch((error) => console.error("[prepay] notifying the Hub failed:", error))
  }
  const ok = session && prepayPaid(session)
  const credit = Number(session?.metadata?.credit ?? 0)

  return (
    <div className="mx-auto max-w-lg px-4 pb-16 pt-12">
      {ok && session ? (
        <>
          <div className="text-4xl">🌱</div>
          <h1 className="mt-2 text-3xl font-bold text-foreground">Thank you, see you in {PREPAY.year}!</h1>
          <p className="mt-3 text-foreground">
            {session.payment_status === "paid" ? "Your payment is in" : "Your SEPA debit is on its way: it counts once it clears"}. You have €{credit.toLocaleString("en-GB")} of room credit for{" "}
            {PREPAY.year}.
          </p>
          <p className="mt-4 rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground">
            We write to {session.customer_details?.email ?? "you"} to confirm your credit. When you book a room in {PREPAY.year}, the price comes off your credit and only the 21% VAT is
            invoiced.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-bold text-foreground">Thank you!</h1>
          <p className="mt-2 text-muted-foreground">We could not find this payment. If you paid, it went through: write to hello@commonshub.brussels if anything looks wrong.</p>
        </>
      )}
      <Link href="/" className="mt-8 inline-block text-sm text-muted-foreground underline-offset-2 hover:underline">
        ← Back to commonshub.brussels
      </Link>
    </div>
  )
}
