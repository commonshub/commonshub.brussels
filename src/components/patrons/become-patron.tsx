"use client"

import Link from "next/link"
import { useState } from "react"

const euro = (n: number) => `€${n.toLocaleString("en-GB")}`

type Kind = "loan" | "donation"

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "donation", label: "Donation" },
  { kind: "loan", label: "Interest-free loan" },
]

/** The smallest donation offered here; loans start at the lowest patron tier. */
export const MIN_DONATION = 1_000

/**
 * Give or lend, and how much (the patron levels, plus €1,000 for a donation;
 * €5,000 to start with), then on to /pay with the amount and what it is for filled in.
 */
export function BecomePatron({ tiers, initial = 5_000 }: { tiers: number[]; initial?: number }) {
  const [kind, setKind] = useState<Kind>("donation")
  const [amount, setAmount] = useState(tiers.includes(initial) ? initial : tiers[0])
  const loan = kind === "loan"
  const amounts = loan ? tiers : [MIN_DONATION, ...tiers.filter((t) => t > MIN_DONATION)]
  const chosen = amounts.includes(amount) ? amount : amounts[0]
  return (
    <>
      <div role="radiogroup" aria-label="A loan or a donation?" className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:inline-grid">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={k.kind === kind}
            onClick={() => setKind(k.kind)}
            className={`min-h-12 rounded-lg px-3 py-2 text-center font-bold leading-tight sm:px-6 ${k.kind === kind ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {loan ? (
        <>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            You lend the community money, <strong className="text-foreground">without interest</strong>. It is not an investment that pays a return: what you lend is what the hub owes you.
          </p>
          <ul className="mt-3 max-w-2xl list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              Your loan is written in the public{" "}
              <Link href="/debt" className="text-primary underline underline-offset-2">
                debt ledger
              </Link>{" "}
              as a debt token in your name.
            </li>
            <li>You can redeem it against the space and what the community offers, or pass it on to another member.</li>
          </ul>
        </>
      ) : (
        <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
          You give the community money, <strong className="text-foreground">with nothing owed in return</strong>. It helps keep the space open for everyone.
        </p>
      )}

      <div role="radiogroup" aria-label={loan ? "How much do you want to lend?" : "How much do you want to give?"} className={`mt-6 grid gap-2 sm:gap-3 ${amounts.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
        {amounts.map((tier) => {
          const on = tier === chosen
          return (
            <button
              key={tier}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setAmount(tier)}
              className={`whitespace-nowrap rounded-xl border-2 px-1 py-4 text-center text-lg font-extrabold sm:text-2xl ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary"}`}
            >
              {euro(tier)}
            </button>
          )
        })}
      </div>
      <Link
        href={`/pay?amount=${chosen}&description=${loan ? "patronage" : "donation"}`}
        className="mt-6 inline-flex min-h-14 items-center justify-center rounded-xl bg-primary px-8 py-3 text-center text-lg font-bold text-primary-foreground hover:opacity-90"
      >
        {loan ? `Lend ${euro(chosen)} and become a patron` : `Give ${euro(chosen)} and become a patron`}
      </Link>
      <p className="mt-4 text-sm text-muted-foreground">
        By bank transfer; the next page has the details.{" "}
        {!loan && (
          <>
            Another amount, or by card?{" "}
            <Link href="/donate" className="text-primary underline underline-offset-2">
              Donate here
            </Link>
            .{" "}
          </>
        )}
        Want to talk first?{" "}
        <a href="mailto:hello@commonshub.brussels" className="text-primary underline underline-offset-2">
          hello@commonshub.brussels
        </a>
      </p>
    </>
  )
}
