import type { Metadata } from "next"
import { headers } from "next/headers"
import Link from "next/link"
import { redirect } from "next/navigation"
import QRCode from "qrcode"
import Stripe from "stripe"

import { auth } from "@/auth"
import { BankTransferDetails } from "@/components/bank-transfer-details"
import { epcQrPayload } from "@/lib/bank-details"
import { checkoutParams, cleanCredit, PREPAY, prepayQuote, transferMessage } from "@/lib/prepay"

export const dynamic = "force-dynamic"

const TITLE = `Prepay your use of the Commons Hub in ${PREPAY.year}`
const DESCRIPTION = `Buy credit for renting our rooms in ${PREPAY.year}, at up to ${Math.round(PREPAY.tiers[0].discount * 100)}% off: your meetings, workshops and events, and money for the Hub now, when it needs it.`

export const metadata: Metadata = {
  title: `${TITLE} | Commons Hub Brussels`,
  description: DESCRIPTION,
  alternates: { canonical: "/prepay" },
  openGraph: { type: "website", url: "/prepay", siteName: "Commons Hub Brussels", title: TITLE, description: DESCRIPTION, locale: "en_BE" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
}

const eur = (n: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)
const pct = (d: number) => `${Math.round(d * 100)}%`

/**
 * Prepaid room credit for the coming year (lib/prepay.ts). `?credit=` is the
 * amount of credit: a preset or any whole amount from the minimum; the form
 * below the presets sets it, so the page works without JavaScript.
 */
export default async function PrepayPage({ searchParams }: { searchParams: Promise<{ credit?: string; error?: string }> }) {
  const { credit: rawCredit, error } = await searchParams
  const typed = rawCredit !== undefined && rawCredit !== ""
  const credit = cleanCredit(rawCredit) ?? PREPAY.presets[1]
  const invalid = typed && cleanCredit(rawCredit) === null
  const q = prepayQuote(credit)
  const message = transferMessage(credit)
  const qr = await QRCode.toString(epcQrPayload(q.price, message), { type: "svg", errorCorrectionLevel: "M", margin: 0 })
  const custom = !(PREPAY.presets as readonly number[]).includes(credit)

  async function payByCard(formData: FormData) {
    "use server"
    const c = cleanCredit(formData.get("credit"))
    const key = process.env.STRIPE_SECRET_KEY
    const host = (await headers()).get("host") ?? "commonshub.brussels"
    const origin = host.startsWith("localhost") ? `http://${host}` : `https://${host}`
    let url: string | null = null
    if (c && key) {
      try {
        const discordId = (await auth())?.user?.discordId ?? null
        url = (await new Stripe(key).checkout.sessions.create(checkoutParams({ origin, credit: c, discordId }))).url
      } catch (e) {
        console.error("[prepay] could not start the checkout:", e)
      }
    }
    redirect(url ?? `/prepay?error=card${c ? `&credit=${c}` : ""}`)
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">Rooms · {PREPAY.year}</p>
      <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">Prepay your {PREPAY.year}</h1>
      <p className="mt-4 text-lg text-foreground">
        Planning meetings, workshops or events next year? Buy your room credit now, at a discount. You save money, and the Hub gets it when it needs it most.
      </p>

      <h2 className="mt-10 text-xl font-bold text-foreground">How much credit?</h2>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Amount of credit">
        {PREPAY.presets.map((amount) => {
          const p = prepayQuote(amount)
          const on = amount === credit
          return (
            <Link
              key={amount}
              href={`/prepay?credit=${amount}`}
              scroll={false}
              replace
              role="radio"
              aria-checked={on}
              className={`rounded-xl border-2 px-2 py-3 text-center transition ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}
            >
              <span className="block text-lg font-semibold text-foreground">{eur(amount)}</span>
              <span className="block text-xs text-muted-foreground">
                {pct(p.discount)} off · pay {eur(p.price)}
              </span>
            </Link>
          )
        })}
      </div>

      <form action="/prepay" method="get" className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm text-muted-foreground">
          Or any amount from {eur(PREPAY.min)}
          <span className="mt-1 flex items-center rounded-lg border border-border bg-background px-3 focus-within:border-primary">
            <span className="text-foreground">€</span>
            <input
              name="credit"
              type="number"
              inputMode="numeric"
              min={PREPAY.min}
              max={PREPAY.max}
              step={1}
              defaultValue={custom ? credit : undefined}
              placeholder="1500"
              className="h-11 w-full min-w-0 bg-transparent px-2 text-foreground outline-none"
            />
          </span>
        </label>
        <button type="submit" className="h-11 rounded-lg border border-border px-4 font-medium text-foreground hover:border-primary">
          Update
        </button>
      </form>
      {invalid && (
        <p className="mt-2 text-sm text-destructive">
          Please choose a whole amount between {eur(PREPAY.min)} and {eur(PREPAY.max)}. For more, write to us.
        </p>
      )}

      <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
        <p className="text-foreground">
          <span className="font-semibold">{eur(q.credit)}</span> of room credit for <span className="font-semibold">{eur(q.price)}</span>: you save {eur(q.saved)} ({pct(q.discount)}).
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          The more you prepay, the bigger the discount:{" "}
          {[...PREPAY.tiers]
            .reverse()
            .map((t) => `${pct(t.discount)} from ${eur(t.from)}`)
            .join(", ")}
          .
        </p>
      </div>

      <h2 className="mt-10 text-xl font-bold text-foreground">How would you like to pay?</h2>
      <div className="mt-4 space-y-4">
        <section className="rounded-xl border-2 border-primary bg-card p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">By card</h3>
            <p className="text-2xl font-bold text-foreground">{eur(q.price)}</p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Once, through Stripe. Add your organisation and its VAT number at checkout; you get a receipt by email.</p>
          {error === "card" && <p className="mt-2 text-sm text-destructive">Card payment isn&apos;t available right now. Please pay by bank transfer, or try again later.</p>}
          <form action={payByCard} className="mt-4">
            <input type="hidden" name="credit" value={q.credit} />
            <button type="submit" className="h-11 w-full rounded-lg bg-primary px-5 font-semibold text-primary-foreground sm:w-auto">
              Pay {eur(q.price)} by card
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border bg-card p-6">
          <h3 className="text-lg font-semibold text-foreground">By bank transfer</h3>
          <p className="mt-1 text-sm text-muted-foreground">Scan the code with your banking app, or copy each detail.</p>
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="w-40 shrink-0 rounded-lg bg-white p-2" role="img" aria-label="QR code for your banking app, with every detail filled in" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="w-full min-w-0">
              <BankTransferDetails amountEur={q.price} message={message} />
            </div>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Please add your name or your organisation to the message, so we know whose credit it is. Need an invoice first? Write to{" "}
            <a href="mailto:hello@commonshub.brussels" className="underline">
              hello@commonshub.brussels
            </a>{" "}
            with your organisation&apos;s details.
          </p>
        </section>
      </div>

      <h2 className="mt-10 text-xl font-bold text-foreground">How it works</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-foreground">
        <li>
          Your credit pays for{" "}
          <Link href="/rooms" className="text-primary underline-offset-2 hover:underline">
            room bookings
          </Link>{" "}
          from 1 January to 31 December {PREPAY.year}, at the usual prices.
        </li>
        <li>VAT is charged when you use the credit: the credit covers the room price, and each booking is invoiced with only the 21% VAT on top.</li>
        <li>Once your payment is in, we confirm your credit by email, and keep track of what is left for you.</li>
      </ul>

      <p className="mt-8 text-xs text-muted-foreground">
        Questions, a bigger amount or a particular need? Write to{" "}
        <a href="mailto:hello@commonshub.brussels" className="underline">
          hello@commonshub.brussels
        </a>
        .
      </p>
    </div>
  )
}
