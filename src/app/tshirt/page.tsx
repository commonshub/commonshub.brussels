import type { Metadata } from "next"
import Image from "next/image"

import { TshirtOrder } from "@/components/tshirt/tshirt-order"
import { batchClosed, TSHIRT } from "@/lib/tshirt"

// The batch deadline is read at request time.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "The Commons Hub T-shirt | Commons Hub Brussels",
  description: "Recycled cotton, printed for the community: the Commons Hub asterisk on the chest, Community is immunity across the back. €35, pickup at the Hub.",
}

const LOOKS = [
  { colour: "Black", print: "orange & cream print", slug: "black" },
  { colour: "Cream", print: "orange & green print", slug: "cream" },
]

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
const eur = (n: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR" }).format(n)

/** The T-shirt pre-order, from @the_sweetbear's member page; paid by card with Stripe Checkout. */
export default function TshirtPage() {
  const closed = batchClosed()
  return (
    <div className="mx-auto max-w-2xl px-4 pb-12 pt-6">
      <h1 className="text-4xl font-bold leading-tight tracking-tight text-foreground">
        The Commons Hub T-shirt <span className="text-primary">pre-order</span>
      </h1>
      <p className="mt-3 max-w-prose text-lg text-muted-foreground">
        Recycled cotton, printed for the community. The Commons Hub asterisk on the chest, <em>Community is immunity</em> across the back.
      </p>
      <p className="mt-4 flex flex-wrap items-baseline gap-2">
        <strong className="text-4xl tracking-tight text-foreground">{eur(TSHIRT.unitPrice)}</strong>
        <span className="text-sm text-muted-foreground">per shirt · VAT included</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
        <span className="rounded-full bg-muted px-3 py-1">{TSHIRT.colours.join(" or ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>
        <span className="rounded-full bg-muted px-3 py-1">{TSHIRT.sizes.join(" · ")}</span>
        <span className="rounded-full bg-muted px-3 py-1">Pickup at the Hub</span>
      </div>

      <p className="mt-6 rounded-xl border border-border border-l-4 border-l-primary bg-background p-4 text-sm">
        {closed ? (
          <>The first batch has closed. Orders now roll into the next batch: we let you know when your shirts are ready.</>
        ) : (
          <>
            <b className="text-foreground">First batch closes {day(TSHIRT.batchCloses)}</b> so the shirts are ready before Christmas. After that, orders roll into the next batch.
          </>
        )}
      </p>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-foreground">The shirt</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {LOOKS.map((look) => (
          <section key={look.slug} className="rounded-xl border border-border bg-background p-3">
            <h3 className="mb-2 text-sm font-semibold text-foreground">
              {look.colour} <span className="font-normal text-muted-foreground">· {look.print}</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(["front", "back"] as const).map((side) => (
                <figure key={side}>
                  <Image
                    src={`/images/tshirt/${look.slug}-${side}.jpg`}
                    alt={`${look.colour} Commons Hub T-shirt, ${side}${side === "front" ? ": orange circle with cream asterisk on the chest" : ": Community is immunity network print"}`}
                    width={323}
                    height={462}
                    className="aspect-square w-full rounded-lg bg-white object-cover object-[50%_20%]"
                  />
                  <figcaption className="mt-1 text-center text-[0.7rem] uppercase tracking-wider text-muted-foreground">{side}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ))}
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-foreground">Your order</h2>
      <TshirtOrder unitPrice={TSHIRT.unitPrice} colours={TSHIRT.colours} sizes={TSHIRT.sizes} maxPerLine={TSHIRT.maxPerLine} />

      <div className="mt-10 border-t border-border pt-4 text-sm text-muted-foreground">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Practical details</h2>
        <p>
          {eur(TSHIRT.unitPrice)} per shirt, {Math.round(TSHIRT.vatRate * 100)}% Belgian VAT included ({eur(TSHIRT.unitPrice / (1 + TSHIRT.vatRate))} net). Paid in advance; the order is confirmed once
          payment is received. Pickup only at {TSHIRT.pickup}. Need something not listed? Ask in {TSHIRT.channel} on Discord: that is where the next batch is decided.
        </p>
      </div>
    </div>
  )
}
