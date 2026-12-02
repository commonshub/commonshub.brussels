"use client"

import Link from "next/link"
import { useState } from "react"

const euro = (n: number) => `€${n.toLocaleString("en-GB")}`

/** Pick how much to lend (the three levels, the middle one to start with), then on to /pay with it filled in. */
export function BecomePatron({ tiers, initial = 5_000 }: { tiers: number[]; initial?: number }) {
  const [amount, setAmount] = useState(tiers.includes(initial) ? initial : tiers[0])
  return (
    <>
      <div role="radiogroup" aria-label="How much do you want to lend?" className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        {tiers.map((tier) => {
          const on = tier === amount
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
      <Link href={`/pay?amount=${amount}&description=patronage`} className="mt-6 inline-flex min-h-14 items-center justify-center rounded-xl bg-primary px-8 py-3 text-center text-lg font-bold text-primary-foreground hover:opacity-90">
        Lend {euro(amount)} and become a patron
      </Link>
    </>
  )
}
