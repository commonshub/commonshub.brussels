import type { Metadata } from "next"
import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, HandCoins, Hourglass, Landmark, Megaphone, Shirt, Sparkles } from "lucide-react"

import { CampaignProgressBar } from "@/components/support/campaign-progress"
import { YearInReviewCard } from "@/components/year-in-review-card"
import { readTierJson } from "@/lib/dataset"
import { loadDebtLedger } from "@/lib/debt"
import { campaignMonths, campaignProgress, type CampaignTx } from "@/lib/support-campaign"

// The progress reads DATA_DIR, which is only mounted at runtime: never prerender.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Support the Commons Hub | Commons Hub Brussels",
  description:
    "After a difficult 2026, the Commons Hub needs €63k of liquidity. Buy a T-shirt, pay your membership, prepay your use of the space, lend us money interest-free, donate on Giveth, or spread the word.",
  openGraph: {
    title: "The Commons Hub needs you",
    description: "Six ways to help the Commons Hub Brussels keep going in 2027 and beyond.",
    images: ["/images/ogimage-default.jpg"],
  },
}

type Way = {
  icon: typeof Shirt
  title: string
  text: ReactNode
  links: { href: string; label: string }[]
}

const WAYS: Way[] = [
  {
    icon: Shirt,
    title: "Buy a T-shirt",
    text: "€35 a piece. Or buy many, for friends and family.",
    links: [{ href: "/tshirt", label: "Get a T-shirt" }],
  },
  {
    icon: Sparkles,
    title: "Pay your membership",
    text: "For a year (€100, €150 or €200, by bank transfer), or for ten years at once (€1,000, €1,500 or €2,000).",
    links: [
      { href: "/membership/pay/150", label: "Pay for a year" },
      { href: "/membership/ten-years", label: "Pay for ten years" },
    ],
  },
  {
    icon: Hourglass,
    title: "Prepay your use of the space for 2027",
    text: "Buy credit at a discount for renting our rooms for your meetings, events and other gatherings.",
    links: [{ href: "/prepay", label: "Buy credit" }],
  },
  {
    icon: Landmark,
    title: "Make an interest-free loan",
    text: "Join the courageous commoners who lent money to get this project started in 2024, and keep it going.",
    links: [{ href: "/patrons", label: "Become a patron" }],
  },
  {
    icon: HandCoins,
    title: "Donate on Giveth",
    text: "Give in crypto on Giveth. During Giveth's matching rounds, every donation, even a small one, also brings in money from a matching fund.",
    links: [{ href: "https://www.giveth.io/project/commons-hub-brussels", label: "Donate on Giveth" }],
  },
  {
    icon: Megaphone,
    title: "Spread the word",
    text: "Do you know people or organisations that could help in any shape or form, by renting the space, sponsoring, donating or lending? Send them this page, or introduce us.",
    links: [{ href: "mailto:hello@commonshub.brussels?subject=Introduction", label: "Introduce us" }],
  },
]

const NEEDS: [string, string][] = [
  ["€18k", "regional tax"],
  ["€13k", "local tax"],
  ["€32k", "to replace the Agora.brussels funds lost in the hack"],
]

const HORIZON: { when: string; what: ReactNode }[] = [
  {
    when: "January",
    what: (
      <>
        The{" "}
        <a href="https://opensourcevillage.org" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
          Open Source Village
        </a>{" "}
        brings together open source developers and community builders to explore the software, hardware and socialware needed to rebuild sovereign
        communities.
      </>
    ),
  },
  { when: "March", what: "The National Gathering of the Commons gathers, for the third time, the people building the commons in Belgium." },
  {
    when: "All year",
    what: (
      <>
        Bringing the Commons Academy to life, a learning programme by the members of the hub on hardware, software, socialware and innerware. And
        building the{" "}
        <a href="https://openbelfry.org/slides" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
          Open Belfry
        </a>{" "}
        to help other communities develop their own tech sovereignty.
      </>
    ),
  },
]

const link = "text-primary underline underline-offset-2"

/** /support: the ways to help the hub through 2027, from the December 2026 update to members. */
export default async function SupportPage() {
  const ledger = await loadDebtLedger().catch(() => null)
  const txs = campaignMonths().flatMap(([y, m]) => {
    const file = readTierJson<{ transactions?: CampaignTx[] } | CampaignTx[]>("public", "transactions.json", y, m)
    return Array.isArray(file) ? file : (file?.transactions ?? [])
  })
  const progress = campaignProgress(ledger ?? { transactions: [] }, txs)
  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-28">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Support the Commons Hub</p>
      <h1 className="mt-1 text-4xl font-extrabold text-foreground sm:text-5xl">The community needs you</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
        2026 has been a difficult year. After only two and a half years, we were well on our way to financial independence by the end of 2027: we
        lost €60k in 2025, and only €20k in 2026.
      </p>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        Then came a couple of setbacks. In May, a hack cost us most of our treasury (€110k). Our taxes to the city and the region went up by 15%, to
        €31k a year (<Link href="/taxes" className={link}>see our taxes</Link>). And we had to spend an unreasonable amount of time on bureaucracy. We
        did our best to stay afloat on our own. Now we need your help.
      </p>

      <section className="mt-10 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-2xl font-bold text-foreground">
          We need <span className="text-primary">€63k</span> of liquidity
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-3">
          {NEEDS.map(([amount, what]) => (
            <li key={what} className="min-w-0">
              <span className="block text-3xl font-extrabold text-foreground">{amount}</span>
              <span className="block text-sm text-muted-foreground">{what}</span>
            </li>
          ))}
        </ul>
        <CampaignProgressBar progress={progress} />
        <p className="mt-5 text-sm text-muted-foreground">
          The{" "}
          <a href="https://agorabelgium.be/" target="_blank" rel="noopener noreferrer" className={link}>
            Agora.brussels
          </a>{" "}
          money was on our account to support democracy projects in Brussels. The collective allocated it to{" "}
          <a href="https://democratiexxl.be/nl/" target="_blank" rel="noopener noreferrer" className={link}>
            DemocracyXXL
          </a>
          ,{" "}
          <a href="https://syntonie.be/" target="_blank" rel="noopener noreferrer" className={link}>
            Syntonie ASBL
          </a>{" "}
          and{" "}
          <a href="https://resiliencemovement.eu/" target="_blank" rel="noopener noreferrer" className={link}>
            ResilienceMovement
          </a>{" "}
          (
          <a href="https://opencollective.com/citizen-democracy/conversations" target="_blank" rel="noopener noreferrer" className={link}>
            more on their collective
          </a>
          ).
        </p>
      </section>

      <h2 className="mt-16 text-3xl font-extrabold text-foreground">How can you help?</h2>
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {WAYS.map(({ icon: Icon, title, text, links }) => (
          <li key={title} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6">
            <h3 className="flex items-center gap-3 text-lg font-semibold text-foreground">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              {title}
            </h3>
            <p className="text-muted-foreground">{text}</p>
            <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 pt-1">
              {links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="group inline-flex items-center gap-1 font-medium text-primary"
                >
                  {l.label}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-muted-foreground">
        Nobody said it was going to be easy, or that it would always go up and to the right. We hope that together we can refill the treasury and keep
        developing the Commons Hub in 2027 and beyond. Thank you for supporting the community 🙏
      </p>

      <h2 className="mt-16 text-3xl font-extrabold text-foreground">Why do we want to continue?</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        As well as the communities and individuals running projects in the space, the hub itself is a working model of a commons: a living experiment
        in how we work as a community, the tools we build for open participation, open data… a place where the imagined turns into structure, tools and
        practice. Imperfect, real and so refreshing.
      </p>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Together we have created a unique common space in the heart of Europe, and more and more communities and organisations benefit from it. Having
        it in such a great location is not cheap. We could move somewhere cheaper, but we believe a common resource belongs in the middle, where it is
        most useful to the community.
      </p>
      <div className="mt-8">
        <YearInReviewCard year="2026" />
      </div>

      <h2 className="mt-16 text-3xl font-extrabold text-foreground">What&apos;s on the horizon</h2>
      <ul className="mt-6 space-y-4">
        {HORIZON.map(({ when, what }) => (
          <li key={when} className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:gap-4">
            <span className="font-semibold text-foreground">{when}</span>
            <span className="text-muted-foreground">{what}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-muted-foreground">
        Member events to meet, share and laugh together, and so much more, to keep making Brussels a more resilient and sovereign city in 2027.
      </p>

      <section className="mt-16 rounded-2xl border border-primary bg-primary/5 p-6 sm:p-10">
        <h2 className="text-2xl font-extrabold text-foreground">Come say hi</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          You are always welcome at our{" "}
          <Link href="/potluck" className={link}>
            Friday potluck lunch
          </Link>{" "}
          at 12:30. Questions, ideas or introductions: write to us at{" "}
          <a href="mailto:hello@commonshub.brussels" className={link}>
            hello@commonshub.brussels
          </a>
          .
        </p>
      </section>
    </div>
  )
}
