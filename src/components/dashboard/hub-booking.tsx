"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { CalendarPlus, Check, CheckCircle2, Copy, Loader2, Share2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { brusselsIso, icsFor, nextHalfHour, todayInBrussels, nowTimeInBrussels, whenText } from "@/lib/hub-booking"
import type { BotInvoice } from "@/lib/invoice-payment"
import { eur, EurSummary, type EurQuote, InvoiceConfirmation, InvoiceToRow, loadOrgs, type Org, OrgForm, OrgPicker, PayChoice } from "@/components/dashboard/euro-payment"

/**
 * The dashboard's Cowork and Book a room, for the member or a guest: the
 * same choices as the Discord commands (/buy, /guestpass, /book), paid in
 * tokens through the bot, without leaving the site; or in euros (coworking
 * and rooms), with an invoice from the bot to the member's organisation,
 * paid now by card or later by transfer (euro-payment.tsx). Then a confirmation:
 * for the member, a calendar file; for a guest, either "we emailed them
 * (you're cc'd)" or a link and QR code to share.
 */

type Mode = "cowork-me" | "cowork-guest" | "cowork-monthly" | "room-me" | "room-guest"

interface Options {
  balance: number
  tokenSymbol: string
  hasWallet?: boolean
  cowork: { item: CoworkItem | null; items?: CoworkItem[]; note?: string }
  guestPass: Record<"half-day" | "day", { price: number; hours: number; eur: number }> & { maxDaysAhead: number }
  rooms: Array<{ slug: string; name: string; capacity?: number; tokenPricePerHour: number | null; bookableFromNote?: string }>
  terms: { cowork: string; room: string }
  disclaimer: string
  eur?: { available: boolean; memberDiscount: number; vatRate: number; cowork: Record<string, EurQuote>; coworkMonthly?: EurQuote; coworkYearly?: EurQuote }
  /** A test user: euros only (invoices in the test copy of Odoo, cards in Stripe's sandbox). */
  test?: boolean
  /** No Discord (signed in with an email address, or a test user): euros only. */
  eurOnly?: boolean
}

/** What an organisation's room credits cover of this booking (the bot's availability with `org`). */
type CreditsQuote = { organisation: string; perWeek: number; left: number; covered: number; overflow: number; leftAfter: number; eur?: EurQuote }

type CoworkItem = { id: string; label: string; price: number; terms: string }

type Done =
  | { kind: "me"; title: string; start: string; end: string; allDay?: boolean; price: number; balanceAfter: number; location: string }
  | { kind: "guest"; guest: string; emailed: boolean | null; passUrl?: string; when: string; price: number; balanceAfter: number }

/** Whole tokens only, rounded down: a fraction of a token cannot be spent. */
const tokens = (n: number) => {
  const whole = Math.floor(n + 1e-9)
  return `${whole.toLocaleString("en-GB")} token${whole === 1 ? "" : "s"}`
}

async function post(action: string, body: Record<string, unknown> = {}) {
  const res = await fetch(`/api/hub/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({ ok: false, error: "Something went wrong, please try again." }))
  if (!res.ok || !data.ok) throw new Error(data.error || "Something went wrong, please try again.")
  return data
}

const TITLES: Record<Mode, string> = {
  "cowork-me": "Cowork today",
  "cowork-monthly": "Unlimited coworking",
  "cowork-guest": "Invite a guest to cowork",
  "room-me": "Book a room",
  "room-guest": "Book a room for a guest",
}

export function HubBookingButton({ mode, children, className }: { mode: Mode; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          {open && <BookingFlow mode={mode} onClose={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** What the room booking starts with, from a booking form on the site: the room (the site's id), the day and times. */
export interface RoomPrefill {
  room?: string
  date?: string
  time?: string
  endTime?: string
  title?: string
}

/** The member's room booking, opened from a public booking form with what they had filled in. */
export function MemberBookingDialog({ open, onOpenChange, prefill }: { open: boolean; onOpenChange: (open: boolean) => void; prefill?: RoomPrefill }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        {open && <BookingFlow mode="room-me" onClose={() => onOpenChange(false)} prefill={prefill} />}
      </DialogContent>
    </Dialog>
  )
}

/** The bot's room slug for the site's room id ("satoshi" → "satoshi-room"), or "". */
function roomSlugFor(id: string | undefined, rooms: Options["rooms"]): string {
  if (!id) return ""
  const want = id.toLowerCase()
  return (rooms.find((r) => r.slug.toLowerCase() === want) ?? rooms.find((r) => r.slug.toLowerCase().startsWith(want) || r.name.toLowerCase().startsWith(want)))?.slug ?? ""
}

function BookingFlow({ mode, onClose, prefill }: { mode: Mode; onClose: () => void; prefill?: RoomPrefill }) {
  const [options, setOptions] = useState<Options | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  // One request id per attempt: a retry after a timeout never pays twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())

  // The form
  const [length, setLength] = useState<"half-day" | "day">("half-day")
  const [date, setDate] = useState(prefill?.date || todayInBrussels())
  const [time, setTime] = useState(() => prefill?.time || (mode.startsWith("room") ? nextHalfHour() : nowTimeInBrussels()))
  const [endTime, setEndTime] = useState(() => prefill?.endTime || (mode.startsWith("room") ? nextHalfHour(60) : ""))
  const [room, setRoom] = useState("")
  const [title, setTitle] = useState(prefill?.title ?? "")
  const [guestName, setGuestName] = useState("")
  const [guestEmail, setGuestEmail] = useState("")
  const [quote, setQuote] = useState<{ price: number; eur?: EurQuote } | null>(null)
  const [coworkItem, setCoworkItem] = useState<string | null>(null)
  // Unlimited coworking: monthly by card, or a year at once by bank transfer (two months free).
  const [period, setPeriod] = useState<"month" | "year">("month")

  // Paying in euros
  const [currency, setCurrency] = useState<"tokens" | "eur">("tokens")
  const [orgs, setOrgs] = useState<Org[] | null>(null)
  const [orgId, setOrgId] = useState<number | null>(null)
  const [view, setView] = useState<"form" | "orgs" | "org-edit" | "pay">("form")
  const [editing, setEditing] = useState<Org | null>(null)
  const [payBusy, setPayBusy] = useState<"card" | "later" | null>(null)
  const [eurDone, setEurDone] = useState<{ what: string; invoice: BotInvoice | null; credits?: { hours: number; left: number; organisation: string }; note?: string } | null>(null)
  // undefined: not checked yet for this organisation and time; null: no credits.
  const [credits, setCredits] = useState<CreditsQuote | null | undefined>(undefined)
  const router = useRouter()

  useEffect(() => {
    post("options")
      .then((o: Options) => {
        setOptions(o)
        setRoom((r) => r || roomSlugFor(prefill?.room, o.rooms) || o.rooms[0]?.slug || "")
        setCoworkItem((c) => c ?? o.cowork.item?.id ?? o.cowork.items?.[0]?.id ?? null)
        if ((o.test || o.eurOnly || mode === "cowork-monthly") && o.eur?.available) chooseCurrency("eur")
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const isGuest = mode.endsWith("guest")
  const isRoom = mode.startsWith("room")
  const euroPossible = !!options?.eur?.available && mode !== "cowork-guest"
  const inEur = euroPossible && currency === "eur"
  const org = orgs?.find((o) => o.id === orgId) ?? null

  function chooseCurrency(c: "tokens" | "eur") {
    setCurrency(c)
    setError(null)
    setRequestId(crypto.randomUUID())
    if (c === "eur" && orgs === null)
      loadOrgs()
        .then((list) => {
          setOrgs(list)
          setOrgId((id) => id ?? (list.find((o) => !o.self) ?? list[0])?.id ?? null)
        })
        .catch((e: Error) => setError(e.message))
  }

  async function payEur(method: "card" | "later") {
    if (!org) return setView("orgs")
    setError(null)
    setPayBusy(method)
    try {
      const target = org.self ? "self" : String(org.id)
      const r =
        mode === "cowork-monthly"
          ? await post("subscribecowork", { org: target, pay: method, period })
          : mode === "cowork-me"
          ? await post("paycowork", { requestId, item: coworkItem, org: target, pay: method })
          : await post("paybook", { requestId, room, start: brusselsIso(date, time), end: brusselsIso(date, endTime), title: title || (isGuest ? `${guestName}'s meeting` : "Meeting"), org: target, pay: method, ...(isGuest ? { guestName, guestEmail } : {}) })
      if (r.checkoutUrl) {
        window.location.href = r.checkoutUrl
        return
      }
      const what = mode === "cowork-monthly" ? `Unlimited coworking (${r.subscription?.name ?? "subscription"}): come whenever you like. We invoice it every ${period}` : mode === "cowork-me" ? `${r.item?.label ?? "Coworking"}, today` : `${r.room.name}, ${whenText(r.start, r.end)}${isGuest ? ` for ${guestName}` : ""}`
      setEurDone({ what, invoice: r.invoice ?? null, credits: r.credits, note: r.checkoutError })
      router.refresh() // the dashboard lists it (pending payment) behind the dialog
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPayBusy(null)
    }
  }
  const roomInfo = options?.rooms.find((r) => r.slug === room)
  // Booking a room for an organisation: does it have room credits for it? (Checked again for another one.)
  useEffect(() => setCredits(undefined), [orgId])
  useEffect(() => {
    if (view !== "pay" || !isRoom || !org || org.self || credits !== undefined) return
    post("availability", { room, start: brusselsIso(date, time), end: brusselsIso(date, endTime), org: String(org.id) })
      .then((a) => setCredits(a.credits ?? null))
      .catch(() => setCredits(null))
  }, [view, isRoom, org, credits, room, date, time, endTime])
  const roomTimesChanged = () => {
    setCredits(undefined)
    setQuote(null)
    setRequestId(crypto.randomUUID())
  }

  async function checkRoom() {
    setError(null)
    if (!endTime || endTime <= time) return setError("The end must be after the start.")
    if (!/:(00|30)$/.test(time) || !/:(00|30)$/.test(endTime)) return setError("Rooms are booked by half hours: start and end on :00 or :30.")
    if (isGuest && !guestName.trim()) return setError("What's your guest's name?")
    setBusy(true)
    try {
      const a = await post("availability", { room, start: brusselsIso(date, time), end: brusselsIso(date, endTime) })
      if (!a.available) throw new Error(a.reason || "The room isn't free then: try another time.")
      setQuote({ price: a.price, eur: a.eur })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function pay() {
    setError(null)
    if (isGuest && !guestName.trim()) return setError("What's your guest's name?")
    setBusy(true)
    try {
      if (mode === "cowork-me") {
        const r = await post("cowork", { requestId, ...(coworkItem ? { item: coworkItem } : {}) })
        const today = todayInBrussels()
        setDone({ kind: "me", title: "Coworking at the Commons Hub", start: today, end: today, allDay: true, price: r.price, balanceAfter: r.balanceAfter, location: "Rue de la Madeleine 51, 1000 Brussels" })
      } else if (mode === "cowork-guest") {
        const r = await post("guestpass", { requestId, length, start: brusselsIso(date, time), guestName, guestEmail })
        setDone({ kind: "guest", guest: r.guest, emailed: r.emailed, passUrl: r.passUrl, when: whenText(r.start, r.end), price: r.price, balanceAfter: r.balanceAfter })
      } else {
        const r = await post("book", { requestId, room, start: brusselsIso(date, time), end: brusselsIso(date, endTime), title: title || (isGuest ? `${guestName}'s meeting` : "Meeting"), ...(isGuest ? { guestName, guestEmail } : {}) })
        setDone(
          isGuest
            ? { kind: "guest", guest: r.guest?.name ?? guestName, emailed: r.guest?.emailed ?? null, passUrl: r.guest?.passUrl, when: `${r.room.name}, ${whenText(r.start, r.end)}`, price: r.price, balanceAfter: r.balanceAfter }
            : { kind: "me", title: `${r.title} (${r.room.name})`, start: r.start, end: r.end, price: r.price, balanceAfter: r.balanceAfter, location: `${r.room.name}, Commons Hub Brussels, Rue de la Madeleine 51, 1000 Brussels` },
        )
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (done) return <Confirmation done={done} onClose={onClose} />
  if (eurDone && !eurDone.invoice && eurDone.credits) return <CreditsConfirmation what={eurDone.what} credits={eurDone.credits} />
  if (eurDone?.invoice) return <InvoiceConfirmation what={eurDone.what} invoice={eurDone.invoice} note={[eurDone.credits ? `${eurDone.credits.hours} h were paid with ${eurDone.credits.organisation}'s room credits.` : "", eurDone.note ?? ""].filter(Boolean).join(" ") || undefined} />
  if (view === "orgs" && orgs)
    return (
      <OrgPicker
        orgs={orgs}
        selected={orgId}
        onPick={setOrgId}
        onEdit={(o) => (setEditing(o), setView("org-edit"))}
        onAdd={() => (setEditing(null), setView("org-edit"))}
        onBack={() => setView("form")}
      />
    )
  if (view === "org-edit")
    return (
      <OrgForm
        org={editing}
        onCancel={() => setView("orgs")}
        onSaved={(saved) => {
          setOrgs((list) => [...(list ?? []).filter((o) => o.id !== saved.id), saved].sort((a, b) => Number(!!a.self) - Number(!!b.self)))
          setOrgId(saved.id)
          setView("orgs")
        }}
      />
    )

  const coworkItems = options ? (options.cowork.items?.length ? options.cowork.items : options.cowork.item ? [options.cowork.item] : []) : []
  const chosenCowork = coworkItems.find((i) => i.id === coworkItem) ?? coworkItems[0]
  const price = mode === "cowork-me" ? chosenCowork?.price : mode === "cowork-guest" ? options?.guestPass[length].price : quote?.price
  const enough = options && price !== undefined ? options.balance >= price : true
  const maxDate = options ? todayInBrussels(options.guestPass.maxDaysAhead) : undefined
  const eurQuote = !inEur ? undefined : mode === "cowork-monthly" ? (period === "year" ? options?.eur?.coworkYearly : options?.eur?.coworkMonthly) : mode === "cowork-me" ? (chosenCowork ? options?.eur?.cowork[chosenCowork.id] : undefined) : quote?.eur
  const eurLabel = mode === "cowork-monthly" ? (period === "year" ? "Unlimited coworking, one year" : "Unlimited coworking, first month") : mode === "cowork-me" ? (chosenCowork?.label.replace(/^Contributor c/, "C") ?? "Coworking") : `${roomInfo?.name ?? "Room"}, ${quote?.eur?.lines[0]?.quantity ?? ""} h`

  if (view === "pay" && eurQuote && org) {
    const back = () => (setError(null), setView("form"))
    if (isRoom && !org.self && credits === undefined) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-muted-foreground" />
    if (credits && credits.covered > 0 && credits.overflow <= 0)
      return <UseCredits credits={credits} busy={payBusy !== null} error={error} onBook={() => payEur("later")} onBack={back} />
    const partly = credits && credits.covered > 0 && credits.eur ? credits : null
    return (
      <PayChoice
        total={partly ? partly.eur!.total : eurQuote.total}
        org={org}
        note={partly ? `${partly.covered} h of this booking use ${partly.organisation}'s room credits (the last ${partly.left} h this week). The other ${partly.overflow} h are invoiced.` : undefined}
        busy={payBusy}
        error={error}
        onCard={() => payEur("card")}
        onLater={() => payEur("later")}
        onBack={back}
      />
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{TITLES[mode]}</DialogTitle>
        <DialogDescription className={mode === "cowork-monthly" ? "sr-only" : undefined}>{mode === "cowork-monthly" ? "Unlimited coworking, monthly or yearly." : options ? (inEur ? `${options.eur?.memberDiscount ? `Members get ${options.eur.memberDiscount}% off. ` : ""}Every booking paid in euros gets an invoice, unless your organisation's room credits cover it.` : `You have ${tokens(options.balance)}.`) : "Loading…"}</DialogDescription>
      </DialogHeader>

      {!options && !error && <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-muted-foreground" />}

      {options && (
        <div className="space-y-4">
          {options.test && <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Test mode: invoices go to the test Odoo, cards to Stripe&apos;s sandbox (card 4242 4242 4242 4242), and no room is really booked.</p>}
          {euroPossible && !options.test && !options.eurOnly && mode !== "cowork-monthly" && (
            <div className="grid grid-cols-2 rounded-full border border-border p-1 text-sm" role="radiogroup" aria-label="Pay with">
              {(["tokens", "eur"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={currency === c}
                  onClick={() => chooseCurrency(c)}
                  className={`min-h-9 rounded-full font-medium transition ${currency === c ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`}
                >
                  {c === "tokens" ? "Tokens" : "Euros"}
                </button>
              ))}
            </div>
          )}

          {!inEur && options.hasWallet === false && <p className="text-sm text-destructive">You don&apos;t have a token wallet yet: ask Elinor on Discord to set one up.</p>}

          {mode === "cowork-me" &&
            (coworkItems.length ? (
              <>
                <div className={`grid gap-2 ${coworkItems.length > 1 ? "grid-cols-2" : ""}`} role="radiogroup" aria-label="Coworking">
                  {coworkItems.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      role="radio"
                      aria-checked={chosenCowork?.id === i.id}
                      onClick={() => {
                        setCoworkItem(i.id)
                        setRequestId(crypto.randomUUID())
                      }}
                      className={`rounded-xl border-2 p-3 text-center text-sm transition ${chosenCowork?.id === i.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}
                    >
                      <span className="block font-semibold text-foreground">{inEur ? i.label.replace(/^Contributor c/, "C") : i.label}</span>
                      <span className="block text-xs text-muted-foreground">{inEur && options.eur?.cowork[i.id] ? `${eur(options.eur.cowork[i.id].total)} incl. VAT` : tokens(i.price)}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{options.cowork.note ?? "For today: there's no advance reservation."}</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Coworking with tokens isn&apos;t available right now.</p>
            ))}

          {mode === "cowork-guest" && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How long">
              {(["half-day", "day"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={length === l}
                  onClick={() => {
                    setLength(l)
                    setRequestId(crypto.randomUUID())
                  }}
                  className={`rounded-xl border-2 p-3 text-center text-sm transition ${length === l ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}
                >
                  <span className="block font-semibold text-foreground">{l === "day" ? "Full day" : "Half day"}</span>
                  <span className="block text-xs text-muted-foreground">
                    {options.guestPass[l].hours}h · {tokens(options.guestPass[l].price)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {isRoom && (
            <div className="space-y-1.5">
              <Label htmlFor="room">Room</Label>
              <select
                id="room"
                value={room}
                onChange={(e) => {
                  setRoom(e.target.value)
                  roomTimesChanged()
                }}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                {options.rooms.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                    {inEur ? "" : r.tokenPricePerHour !== null ? ` · ${tokens(r.tokenPricePerHour)}/h` : ""}
                  </option>
                ))}
              </select>
              {roomInfo?.bookableFromNote && <p className="text-xs text-muted-foreground">{roomInfo.bookableFromNote}</p>}
            </div>
          )}

          {mode === "cowork-monthly" && (
            <>
              <p className="text-sm text-muted-foreground">Come and cowork whenever the hub is open, as often as you like. Cancel anytime: write to us.</p>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How you pay">
                {(
                  [
                    { id: "month", title: "Monthly, by card", price: `${eur(options.eur?.coworkMonthly?.untaxed ?? 100)} a month + VAT`, note: "Charged every month" },
                    { id: "year", title: "Yearly, by bank transfer", price: `${eur(options.eur?.coworkYearly?.untaxed ?? 1000)} a year + VAT`, note: "Two months free" },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={period === o.id}
                    onClick={() => setPeriod(o.id)}
                    className={`rounded-xl border-2 p-3 text-left transition ${period === o.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted"}`}
                  >
                    <span className="block text-sm font-semibold text-foreground">{o.title}</span>
                    <span className="block text-sm text-foreground">{o.price}</span>
                    <span className="block text-xs text-muted-foreground">{o.note}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {mode !== "cowork-me" && mode !== "cowork-monthly" && (
            <div className="grid grid-cols-2 gap-3">
              <div className={`space-y-1.5 ${isRoom ? "col-span-2" : ""}`}>
                <Label htmlFor="date">Date</Label>
                <Input id="date" type="date" value={date} min={todayInBrussels()} max={mode === "cowork-guest" ? maxDate : undefined} onChange={(e) => (setDate(e.target.value), roomTimesChanged())} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="start">{isRoom ? "From" : "Starts at"}</Label>
                <Input id="start" type="time" step={isRoom ? 1800 : 60} value={time} onChange={(e) => (setTime(e.target.value), roomTimesChanged())} />
              </div>
              {isRoom && (
                <div className="space-y-1.5">
                  <Label htmlFor="end">To</Label>
                  <Input id="end" type="time" step={1800} value={endTime} onChange={(e) => (setEndTime(e.target.value), roomTimesChanged())} />
                </div>
              )}
            </div>
          )}

          {isRoom && (
            <div className="space-y-1.5">
              <Label htmlFor="title">What for</Label>
              <Input id="title" value={title} maxLength={100} placeholder={isGuest ? "e.g. Team meeting" : "e.g. Workshop"} onChange={(e) => setTitle(e.target.value)} />
            </div>
          )}

          {isGuest && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="guest-name">Guest&apos;s name</Label>
                <Input id="guest-name" value={guestName} maxLength={80} autoComplete="off" onChange={(e) => setGuestName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="guest-email">Guest&apos;s email (optional)</Label>
                <Input id="guest-email" type="email" value={guestEmail} maxLength={200} autoComplete="off" onChange={(e) => setGuestEmail(e.target.value)} />
                <p className="text-xs text-muted-foreground">With an email, we send them the instructions to enter and cc you. Without, you get a link to share.</p>
              </div>
            </>
          )}

          {inEur && eurQuote && (
            <>
              <EurSummary quote={eurQuote} label={eurLabel} />
              <InvoiceToRow org={org} onClick={() => orgs && setView("orgs")} />
            </>
          )}

          {!inEur && price !== undefined && (
            <div className="rounded-xl bg-muted p-3 text-sm">
              <p className="font-semibold text-foreground">Cost: {tokens(price)}</p>
              {!enough && <p className="mt-1 text-destructive">You don&apos;t have enough tokens for this. You can /claim tokens for a contribution on Discord.</p>}
              <p className="mt-1 text-xs text-muted-foreground">{isRoom ? options.terms.room : mode === "cowork-me" ? chosenCowork?.terms : options.terms.cowork}</p>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            {isRoom && !quote ? (
              <Button onClick={checkRoom} disabled={busy || !room}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Check availability
              </Button>
            ) : inEur ? (
              <Button
                onClick={() => (!org ? orgs && setView("orgs") : mode === "cowork-monthly" ? payEur(period === "year" ? "later" : "card") : setView("pay"))}
                disabled={!eurQuote || orgs === null || payBusy !== null || (isGuest && !guestName.trim())}
              >
                {(orgs === null || payBusy !== null) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {!org
                  ? "Choose who we invoice"
                  : mode === "cowork-monthly" && period === "year"
                    ? `Get the invoice (${eurQuote ? eur(eurQuote.total) : ""})`
                    : mode === "cowork-monthly"
                      ? `Pay ${eurQuote ? eur(eurQuote.total) : ""} by card`
                      : `Pay ${eurQuote ? eur(eurQuote.total) : ""}`}
              </Button>
            ) : (
              <Button onClick={pay} disabled={busy || !enough || price === undefined}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirm and pay {price !== undefined ? tokens(price) : ""}
              </Button>
            )}
          </div>
        </div>
      )}
      {!options && error && <p className="text-sm text-destructive">{error}</p>}
    </>
  )
}

function Confirmation({ done, onClose }: { done: Done; onClose: () => void }) {
  if (done.kind === "me") {
    const ics = icsFor(done)
    return (
      <>
        <DialogHeader>
          <DialogTitle>You&apos;re all set 🎉</DialogTitle>
          <DialogDescription>
            {done.title}, {done.allDay ? "today" : whenText(done.start, done.end)}. Paid {tokens(done.price)}; you have {tokens(done.balanceAfter)} left.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" asChild>
            <a href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`} download="commons-hub.ics">
              <CalendarPlus className="mr-2 h-4 w-4" /> Add to my calendar
            </a>
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </>
    )
  }
  return <GuestConfirmation done={done} onClose={onClose} />
}

function GuestConfirmation({ done, onClose }: { done: Extract<Done, { kind: "guest" }>; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const share = !done.emailed && done.passUrl

  useEffect(() => {
    if (!share) return
    import("qrcode").then((QR) => QR.toString(done.passUrl!, { type: "svg", errorCorrectionLevel: "M", margin: 0 })).then(setQr).catch(() => setQr(null))
  }, [share, done.passUrl])

  return (
    <>
      <DialogHeader>
        <DialogTitle>Your guest {done.guest} is welcome at the hub</DialogTitle>
        <DialogDescription>
          {done.when}. Paid {tokens(done.price)}; you have {tokens(done.balanceAfter)} left.
        </DialogDescription>
      </DialogHeader>
      {done.emailed ? (
        <p className="text-sm text-foreground">We&apos;ve sent them the instructions to enter (you are cc&apos;d).</p>
      ) : share ? (
        <div className="space-y-4">
          {done.emailed === false && <p className="text-sm text-destructive">We couldn&apos;t send the email to your guest, so please share the link with them.</p>}
          <p className="text-sm text-foreground">Share this link with them, with the instructions to enter, or ask them to scan this QR code.</p>
          {qr && <div className="mx-auto w-48 rounded-xl bg-white p-3" role="img" aria-label="QR code of the guest's link" dangerouslySetInnerHTML={{ __html: qr }} />}
          <div className="flex gap-2">
            <Input readOnly value={done.passUrl} onFocus={(e) => e.target.select()} className="font-mono text-xs" aria-label="Link for your guest" />
            <Button
              variant="outline"
              size="icon"
              aria-label={copied ? "Copied" : "Copy the link"}
              onClick={() => navigator.clipboard.writeText(done.passUrl!).then(() => setCopied(true))}
            >
              {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
            </Button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button variant="outline" size="icon" aria-label="Share" onClick={() => navigator.share({ title: "Your pass to the Commons Hub", url: done.passUrl }).catch(() => {})}>
                <Share2 className="h-4 w-4" />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">The link opens the door during their visit only. It&apos;s personal: share it with your guest alone.</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">The door link was sent to you on Discord.</p>
      )}
      <div className="flex justify-end">
        <Button onClick={onClose}>Done</Button>
      </div>
    </>
  )
}

/** The booking is fully covered by the organisation's room credits: no invoice. */
function UseCredits({ credits, busy, error, onBook, onBack }: { credits: CreditsQuote; busy: boolean; error: string | null; onBook: () => void; onBack: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Use room credits</DialogTitle>
        <DialogDescription>
          {credits.organisation} has {credits.left} h of room credits left this week (of {credits.perWeek} h). This booking uses {credits.covered} h: no invoice.
        </DialogDescription>
      </DialogHeader>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-between gap-2">
        <Button variant="outline" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button onClick={onBook} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Book with credits
        </Button>
      </div>
    </>
  )
}

function CreditsConfirmation({ what, credits }: { what: string; credits: { hours: number; left: number; organisation: string } }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CheckCircle2 className="h-6 w-6 text-green-700 dark:text-green-400" aria-hidden /> Booked
        </DialogTitle>
        <DialogDescription>
          {what}. Paid with {credits.hours} h of {credits.organisation}&apos;s room credits: {credits.left} h left this week.
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-end">
        <Button onClick={() => window.location.assign("/")}>Done</Button>
      </div>
    </>
  )
}
