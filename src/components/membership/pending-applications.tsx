"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { useNostr } from "@/components/nostr-provider"
import { Button } from "@/components/ui/button"
import { buildVouch, knownNames, type PublicApplication } from "@/lib/membership-application"

type Row = PublicApplication & { vouchedBy: Array<{ discordId: string; name: string }> }

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" })

/** The applications, each with its answers, who vouched, and a button to vouch (members with tokens). */
export function PendingApplications({
  applications,
  me,
  canVouch,
  canMarkPaid,
  needed,
  sitePubkey,
  community,
  relays,
}: {
  applications: Row[]
  me: string
  canVouch: boolean
  canMarkPaid: boolean
  needed: number
  sitePubkey: string
  community: { guildId: string; name: string }
  relays: string[]
}) {
  const nostr = useNostr()
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [messages, setMessages] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<Filter>("all")

  const vouch = async (a: Row) => {
    setBusy(a.id)
    setMessages((m) => ({ ...m, [a.id]: "" }))
    try {
      await nostr.signAndPublish(buildVouch(a.id, a.name, community, sitePubkey), relays)
      const res = await fetch("/api/membership/vouch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id }) })
      const data = (await res.json()) as { status?: string; vouchers?: string[]; error?: string }
      if (!res.ok) throw new Error(data.error || "Could not record the vouch")
      setMessages((m) => ({
        ...m,
        [a.id]: data.status === "approved" ? `Accepted! ${a.name} got the payment link.` : `Thanks! ${data.vouchers?.length ?? 1} of ${needed} vouches.`,
      }))
      router.refresh()
    } catch (error) {
      setMessages((m) => ({ ...m, [a.id]: error instanceof Error ? error.message : "Could not record the vouch" }))
    } finally {
      setBusy(null)
    }
  }

  const markPaid = async (a: Row) => {
    if (!window.confirm(`Mark ${a.name}'s membership as paid? They'll get the welcome email now.`)) return
    setBusy(a.id)
    setMessages((m) => ({ ...m, [a.id]: "" }))
    try {
      const res = await fetch("/api/membership/mark-paid", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id }) })
      const data = (await res.json()) as { already?: boolean; error?: string }
      if (!res.ok) throw new Error(data.error || "Could not mark it as paid")
      setMessages((m) => ({ ...m, [a.id]: data.already ? `${a.name} was already a member.` : `Done: ${a.name} is a member and got the welcome email.` }))
      router.refresh()
    } catch (error) {
      setMessages((m) => ({ ...m, [a.id]: error instanceof Error ? error.message : "Could not mark it as paid" }))
    } finally {
      setBusy(null)
    }
  }

  if (applications.length === 0) return <p className="text-muted-foreground">No pending applications right now.</p>
  const count = (f: Filter) => (f === "all" ? applications.length : applications.filter((a) => a.status === f).length)
  const shown = filter === "all" ? applications : applications.filter((a) => a.status === filter)
  return (
    <>
      <div role="group" aria-label="Filter by status" className="mb-4 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`flex min-w-0 flex-col items-center rounded-md px-1 py-2 transition ${filter === f.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            <span className="text-xl font-bold tabular-nums leading-tight">{count(f.key)}</span>
            <span className="truncate text-xs">{f.label}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="text-muted-foreground">{FILTERS.find((f) => f.key === filter)!.empty}</p>}
    <ul className="flex flex-col gap-4">
      {!canVouch && (
        <li className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
          Only members who hold tokens can vouch. You earn tokens by contributing, for example by taking a <a href="/shifts" className="text-primary underline">shift</a>.
        </li>
      )}
      {shown.map((a) => {
        const mine = a.vouchedBy.some((v) => v.discordId === me)
        return (
          <li key={a.id} className="rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-foreground">{a.name}</h2>
              <span className="text-sm text-muted-foreground">
                {a.type !== "individual" ? `${a.type}${a.people ? ` · ${a.people} people` : ""} · ` : ""}applied {when(a.submittedAt)}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-sm">
              {[
                ["Website", a.website],
                ["How the community can help", a.needs.join("; ")],
                ["Can contribute", a.contribute],
                ["Heard about us", a.heardFrom],
                ["Knows at the hub", knownNames(a)],
                ["Anything else", a.notes],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="font-medium text-foreground">{k}</dt>
                    <dd className="whitespace-pre-line break-words text-muted-foreground">{v}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <StatusBadge status={a.status} />
                <span>
                  {a.status === "pending" ? `${a.vouchedBy.length} of ${needed} vouches` : a.status === "member" && a.paidAt ? `paid ${when(a.paidAt)}${a.paidVia === "bank transfer" ? " by bank transfer" : a.paidVia === "marked" ? " (marked by a steward)" : ""}` : "vouched"}
                  {a.vouchedBy.length > 0 && <>: {a.vouchedBy.map((v) => v.name).join(", ")}</>}
                  {a.status === "pending" && a.paidAt && " · already paid"}
                </span>
              </span>
              {a.status === "approved" && canMarkPaid && (
                <Button size="sm" variant="outline" disabled={busy === a.id} onClick={() => markPaid(a)}>
                  {busy === a.id ? "Sending…" : "Mark as paid"}
                </Button>
              )}
              {a.status === "pending" &&
                (mine ? (
                  <span className="text-sm font-medium text-primary">You vouched</span>
                ) : (
                  <Button size="sm" disabled={!canVouch || busy === a.id} onClick={() => vouch(a)}>
                    {busy === a.id ? "Vouching…" : `Vouch for ${a.name.split(" ")[0]}`}
                  </Button>
                ))}
            </div>
            {messages[a.id] && <p className="mt-2 text-sm text-muted-foreground">{messages[a.id]}</p>}
          </li>
        )
      })}
    </ul>
    </>
  )
}

const STATUS: Record<Row["status"], { label: string; className: string }> = {
  pending: { label: "Pending vouches", className: "bg-muted text-muted-foreground" },
  approved: { label: "Pending payment", className: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" },
  member: { label: "Member 🎉", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100" },
}

function StatusBadge({ status }: { status: Row["status"] }) {
  const s = STATUS[status]
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>
}

type Filter = "all" | Row["status"]
const FILTERS: Array<{ key: Filter; label: string; empty: string }> = [
  { key: "all", label: "All", empty: "No applications right now." },
  { key: "pending", label: "To vouch", empty: "Nobody is waiting for vouches." },
  { key: "approved", label: "To pay", empty: "Nobody is waiting to pay." },
  { key: "member", label: "Members", empty: "No new members in the last 30 days." },
]
