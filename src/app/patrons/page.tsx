import type { Metadata } from "next"
import Link from "next/link"

import { BecomePatron } from "@/components/patrons/become-patron"
import { loadDebtLedger } from "@/lib/debt"
import { patronsFromLedger, type Patron, type PatronTier } from "@/lib/patrons"

/** The ledger is read at most once a day; the page is rebuilt on the same beat. */
export const revalidate = 86_400

export const metadata: Metadata = {
  title: "Patrons | Commons Hub Brussels",
  description: "The people and companies who lent the money that opened the Commons Hub Brussels in 2024, interest-free, and how to become a patron.",
  openGraph: {
    title: "The patrons of the Commons Hub Brussels",
    description: "The people and companies who lent the money that opened the Commons Hub in 2024, interest-free.",
    images: ["/images/ogimage-default.jpg"],
  },
}

/** Whole euros: "€66,000". */
const formatEuro = (n: number) => `€${Math.round(n).toLocaleString("en-GB")}`

/** Bigger faces for bigger tiers. */
const TIERS: Record<PatronTier, { face: string; text: string; grid: string }> = {
  10_000: { face: "h-32 w-32 sm:h-40 sm:w-40 text-4xl", text: "text-xl", grid: "gap-x-10 gap-y-8" },
  5_000: { face: "h-24 w-24 sm:h-28 sm:w-28 text-3xl", text: "text-lg", grid: "gap-x-8 gap-y-6" },
  2_000: { face: "h-20 w-20 text-2xl", text: "text-base", grid: "gap-x-6 gap-y-6" },
}

const initials = (name: string) =>
  name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("")

function Face({ patron }: { patron: Patron }) {
  const { face, text } = TIERS[patron.tier]
  const inner = (
    <>
      {patron.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={patron.photo} alt="" loading="lazy" className={`${face} rounded-full ${patron.logo ? "border border-border bg-white object-contain p-3" : "bg-muted object-cover"}`} />
      ) : (
        <span aria-hidden className={`${face} flex items-center justify-center rounded-full bg-primary/10 font-bold text-primary`}>
          {initials(patron.name)}
        </span>
      )}
      <span className={`${text} max-w-[11rem] text-center font-semibold leading-tight text-foreground`}>{patron.name}</span>
    </>
  )
  return (
    <li className="flex">
      {patron.url ? (
        <a href={patron.url} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-2 rounded-xl hover:opacity-80">
          {inner}
        </a>
      ) : (
        <span className="flex flex-col items-center gap-2">{inner}</span>
      )}
    </li>
  )
}

/** /patrons: who put in the money that opened the hub in 2024 (from the debt ledger), and how to join them. */
export default async function PatronsPage() {
  const { patrons, tiers, total } = patronsFromLedger(await loadDebtLedger())

  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-28">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Thank you</p>
      <h1 className="mt-1 text-4xl font-extrabold text-foreground sm:text-5xl">Our patrons</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
        In 2024, {patrons.length} people and companies lent <strong className="text-foreground">{formatEuro(total)}</strong> to open the Commons Hub Brussels. No bank, no investor fund: a
        community that decided this place should exist. Each of them gave the community an <strong className="text-foreground">interest-free loan</strong>, recorded in the open in our{" "}
        <Link href="/debt" className="text-primary underline underline-offset-2">
          debt ledger
        </Link>
        .
      </p>

      {tiers
        .filter((t) => t.patrons.length > 0)
        .map(({ tier, patrons: inTier }) => (
          <section key={tier} className="mt-12">
            <h2 className="flex items-baseline gap-3 border-b border-border pb-2 text-2xl font-bold text-foreground">
              {formatEuro(tier)} patrons
              <span className="text-base font-normal text-muted-foreground">{inTier.length}</span>
            </h2>
            <ul className={`mt-6 flex flex-wrap justify-center sm:justify-start ${TIERS[tier].grid}`}>
              {inTier.map((p) => (
                <Face key={p.ledgerName} patron={p} />
              ))}
            </ul>
          </section>
        ))}

      <section className="mt-16 rounded-2xl border border-primary bg-primary/5 p-6 sm:p-10">
        <h2 className="text-3xl font-extrabold text-foreground">Become a patron</h2>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
          Becoming a patron means giving the community an <strong className="text-foreground">interest-free loan</strong>. It is not a donation, and not an investment that pays a return: you lend
          the hub money so that a place for the commons can exist in the heart of Brussels.
        </p>
        <ul className="mt-4 max-w-2xl list-disc space-y-1 pl-5 text-muted-foreground">
          <li>No interest: what you lend is what the hub owes you.</li>
          <li>
            Your loan is written in the public{" "}
            <Link href="/debt" className="text-primary underline underline-offset-2">
              debt ledger
            </Link>{" "}
            as a debt token in your name.
          </li>
          <li>You can redeem it against the space and what the community offers, or pass it on to another member.</li>
        </ul>
        <BecomePatron tiers={[...tiers].reverse().map((t) => t.tier)} />
        <p className="mt-4 text-sm text-muted-foreground">
          By bank transfer; the next page has the details. Want to talk first?{" "}
          <a href="mailto:hello@commonshub.brussels" className="text-primary underline underline-offset-2">
            hello@commonshub.brussels
          </a>
        </p>
      </section>
    </div>
  )
}
