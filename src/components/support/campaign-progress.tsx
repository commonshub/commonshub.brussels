import Link from "next/link"

import type { CampaignProgress } from "@/lib/support-campaign"

const euro = (n: number) => `€${Math.round(n).toLocaleString("en-GB")}`
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`

/**
 * How far the campaign got: one bar, a segment per kind of help (loans,
 * T-shirts, yearly memberships), each also named in the legend with its
 * amount, so the colours are never the only way to tell them apart.
 */
export function CampaignProgressBar({ progress }: { progress: CampaignProgress }) {
  const { goal, total } = progress
  const segments = [
    { key: "loans", label: "Interest-free loans", amount: progress.loansTotal, colour: "bg-primary" },
    { key: "shirts", label: plural(progress.shirts, "T-shirt", "T-shirts"), amount: progress.shirtsAmount, colour: "bg-[#f2b134]" },
    {
      key: "memberships",
      label: plural(progress.memberships, "yearly membership", "yearly memberships"),
      amount: progress.membershipsAmount,
      colour: "bg-[#2f6f63]",
    },
  ]
  const percent = Math.min(100, (total / goal) * 100)

  return (
    <div className="mt-8 border-t border-border pt-6">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-extrabold text-foreground">{euro(total)}</span>
        <span className="text-muted-foreground">
          raised of {euro(goal)} · {Math.floor(percent)}%
        </span>
      </p>
      <div
        role="img"
        aria-label={`${euro(total)} raised of ${euro(goal)}: ${segments.map((s) => `${s.label} ${euro(s.amount)}`).join(", ")}`}
        className="mt-3 flex h-4 gap-[2px] overflow-hidden rounded-full bg-muted"
      >
        {segments
          .filter((s) => s.amount > 0)
          .map((s) => (
            <div
              key={s.key}
              title={`${s.label}: ${euro(s.amount)}`}
              className={`${s.colour} h-full first:rounded-l-full`}
              // A small amount still shows as a sliver.
              style={{ width: `${Math.max((s.amount / goal) * 100, 0.75)}%` }}
            />
          ))}
      </div>
      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
        {segments.map((s) => (
          <li key={s.key} className="flex min-w-0 items-start gap-2">
            <span aria-hidden className={`${s.colour} mt-1 h-3 w-3 shrink-0 rounded-sm`} />
            <span className="min-w-0">
              <span className="font-semibold text-foreground">{euro(s.amount)}</span>{" "}
              <span className="text-muted-foreground">{s.label}</span>
            </span>
          </li>
        ))}
      </ul>
      {progress.loans.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Lent since {new Date(`${progress.start}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} by{" "}
          {progress.loans.map((l, i) => (
            <span key={l.name}>
              {i > 0 && (i === progress.loans.length - 1 ? " and " : ", ")}
              {l.name} ({euro(l.amount)})
            </span>
          ))}
          . Thank you! See all our{" "}
          <Link href="/patrons" className="text-primary underline underline-offset-2">
            patrons
          </Link>
          .
        </p>
      )}
    </div>
  )
}
