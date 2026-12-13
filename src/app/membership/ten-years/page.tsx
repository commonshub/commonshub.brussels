import type { Metadata } from "next"
import { headers } from "next/headers"
import Link from "next/link"
import { redirect } from "next/navigation"
import QRCode from "qrcode"
import Stripe from "stripe"

import { auth } from "@/auth"
import { BankTransferDetails } from "@/components/bank-transfer-details"
import { epcQrPayload } from "@/lib/bank-details"
import { TEN_YEARS_PRICES, TEN_YEARS_RANGE } from "@/lib/membership-application"
import { checkoutParams, cleanRef, perMonth, TEN_YEARS, tenYearsPrice, tenYearsUntil, transferMessage } from "@/lib/membership-ten-years"

// "Member until" is today plus ten years.
export const dynamic = "force-dynamic"

const TITLE = "Ten years of Commons Hub membership, paid once"
const DESCRIPTION = `Be a member of the Commons Hub Brussels for ${TEN_YEARS.years} years with a single payment of ${TEN_YEARS_RANGE}, you choose: from about €${perMonth(TEN_YEARS_PRICES[0].amount)} a month, and money up front for the Hub's long run.`

export const metadata: Metadata = {
  title: `${TITLE} | Commons Hub Brussels`,
  description: DESCRIPTION,
  alternates: { canonical: "/membership/ten-years" },
  openGraph: { type: "website", url: "/membership/ten-years", siteName: "Commons Hub Brussels", title: TITLE, description: DESCRIPTION, locale: "en_BE" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
}

const eur = (n: number) => `€${n.toLocaleString("en-GB")}`

/**
 * The ten-year membership offer (lib/membership-ten-years.ts). For members
 * and accepted applicants. `?amount=` picks one of the three amounts (the
 * regular one by default); `?ref=` is an accepted application's id, which
 * ties the payment to it (never a name or an email address).
 */
export default async function TenYearsPage({ searchParams }: { searchParams: Promise<{ amount?: string; ref?: string; error?: string }> }) {
  const { amount: rawAmount, ref: rawRef, error } = await searchParams
  const ref = cleanRef(rawRef)
  const price = tenYearsPrice(rawAmount)
  const message = transferMessage(ref)
  const qr = await QRCode.toString(epcQrPayload(price.amount, message), { type: "svg", errorCorrectionLevel: "M", margin: 0 })

  async function payByCard(formData: FormData) {
    "use server"
    const r = cleanRef(formData.get("ref"))
    const amount = tenYearsPrice(formData.get("amount")).amount
    const key = process.env.STRIPE_SECRET_KEY
    const host = (await headers()).get("host") ?? "commonshub.brussels"
    const origin = host.startsWith("localhost") ? `http://${host}` : `https://${host}`
    let url: string | null = null
    if (key) {
      try {
        const discordId = (await auth())?.user?.discordId ?? null
        url = (await new Stripe(key).checkout.sessions.create(checkoutParams({ origin, amount, ref: r, discordId }))).url
      } catch (e) {
        console.error("[ten-years] could not start the checkout:", e)
      }
    }
    redirect(url ?? `/membership/ten-years?error=card&amount=${amount}${r ? `&ref=${r}` : ""}`)
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">Membership</p>
      <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">Ten years, paid once</h1>
      <p className="mt-4 text-lg text-foreground">
        Make the Commons Hub your home for the next decade. One payment, and you are a member until{" "}
        <span className="font-semibold">{tenYearsUntil()}</span>.
      </p>

      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          [`about €${perMonth(price.amount)}`, "a month, over ten years"],
          ["no renewals", "no card to keep up to date, no reminders"],
          ["the Hub's long run", "money up front for rent and the works ahead"],
        ].map(([big, small]) => (
          <li key={big} className="rounded-xl border border-border bg-card p-4">
            <p className="text-lg font-bold text-foreground">{big}</p>
            <p className="mt-1 text-sm text-muted-foreground">{small}</p>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-sm text-muted-foreground">
        It is the same individual membership: community events, rooms at community price, a say in the decisions and tokens for your contributions. For members, and for anyone whose
        application was accepted. New here?{" "}
        <Link href="/membership" className="text-primary underline-offset-2 hover:underline">
          Apply first
        </Link>
        : membership grows at the speed of trust.
      </p>

      <h2 className="mt-10 text-xl font-bold text-foreground">How much?</h2>
      <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Amount for ten years">
        {TEN_YEARS_PRICES.map((p) => (
          <Link
            key={p.amount}
            href={`/membership/ten-years?amount=${p.amount}${ref ? `&ref=${ref}` : ""}`}
            scroll={false}
            replace
            role="radio"
            aria-checked={p.amount === price.amount}
            className={`rounded-xl border-2 px-2 py-3 text-center transition ${p.amount === price.amount ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/60"}`}
          >
            <span className="block text-lg font-semibold text-foreground">{eur(p.amount)}</span>
            <span className="block text-xs">{p.label}</span>
          </Link>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Pay what fits your income and situation: the same three levels as the monthly membership, for a hundred months.</p>

      <h2 className="mt-10 text-xl font-bold text-foreground">How would you like to pay?</h2>
      <div className="mt-4 space-y-4">
        <section className="rounded-xl border-2 border-primary bg-card p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">By card</h3>
            <p className="text-2xl font-bold text-foreground">{eur(price.amount)}</p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Once, through Stripe. You get a receipt by email.</p>
          {error === "card" && <p className="mt-2 text-sm text-destructive">Card payment isn&apos;t available right now. Please pay by bank transfer, or try again later.</p>}
          <form action={payByCard} className="mt-4">
            <input type="hidden" name="amount" value={price.amount} />
            {ref && <input type="hidden" name="ref" value={ref} />}
            <button type="submit" className="h-11 w-full rounded-lg bg-primary px-5 font-semibold text-primary-foreground sm:w-auto">
              Pay {eur(price.amount)} by card
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <h3 className="text-lg font-semibold text-foreground">By bank transfer</h3>
          <p className="mt-1 text-sm text-muted-foreground">Scan the code with your banking app, or copy each detail.</p>
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="w-40 shrink-0 rounded-lg bg-white p-2" role="img" aria-label="QR code for your banking app, with every detail filled in" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="w-full min-w-0">
              <BankTransferDetails amountEur={price.amount} message={message} />
            </div>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            {ref ? "Please keep the message exactly as it is: it's how we match your transfer to your membership." : "Please add your name to the message, so we know who the transfer is from."}{" "}
            Transfers take one or two working days; we&apos;ll email you once it has arrived.
          </p>
        </section>
      </div>

      <p className="mt-8 text-xs text-muted-foreground">
        Already paying monthly or yearly? We stop that subscription once your ten years are in, so you&apos;re never charged twice. The membership fee supports the association and
        the life of its community: it is not payment for a service. Coworking, rooms and event tickets stay separate, invoiced with VAT at the community price. Questions? Write to{" "}
        <a href="mailto:hello@commonshub.brussels" className="underline">
          hello@commonshub.brussels
        </a>
        .
      </p>
    </div>
  )
}
