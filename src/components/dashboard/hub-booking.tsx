"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { CalendarPlus, Check, CheckCircle2, Copy, Loader2, Share2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { brusselsIso, icsFor, nextHalfHour, plusHours, roomNotes, todayInBrussels, nowTimeInBrussels, whenText } from "@/lib/hub-booking"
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

/** "room": the room booking for whoever they pick (themselves, one of their organisations, someone else), as on /book. */
type Mode = "cowork-me" | "cowork-guest" | "cowork-monthly" | "room-me" | "room-guest" | "room"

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
  room: "Book a room",
}

/** What can come with a room (told to the hub in the booking's notes). */
const ROOM_OPTIONS = ["Projector", "Whiteboard", "Facilitation kit", "Coffee & tea", "Snacks"] as const
const DURATIONS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const hoursText = (h: number) => (h === 0.5 ? "30 min" : `${h} hour${h === 1 ? "" : "s"}`)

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
        {open && <BookingFlow mode="room" onClose={() => onOpenChange(false)} prefill={prefill} />}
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

/** /book for someone signed in: the same flow as the dashboard's Book a room, on the page. */
export function RoomBookingPage({ prefill }: { prefill?: RoomPrefill }) {
  const router = useRouter()
  return (
    <Dialog open modal={false}>
      <div className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
        <BookingFlow mode="room" prefill={prefill} onClose={() => router.push("/")} />
      </div>
    </Dialog>
  )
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
  const [orgsFailed, setOrgsFailed] = useState(false)
  const [quote, setQuote] = useState<{ price: number; eur?: EurQuote } | null>(null)
  const [coworkItem, setCoworkItem] = useState<string | null>(null)
  // Unlimited coworking: monthly by card, or a year at once by bank transfer (two months free).
  const [period, setPeriod] = useState<"month" | "year">("month")
  // Booking a room for anyone ("room"): someone else, or one of their organisations (orgId); how many, how long, options, notes.
  const [forGuest, setForGuest] = useState(false)
  const [people, setPeople] = useState("")
  const [duration, setDuration] = useState(() => {
    // From a public form's start and end: the nearest duration we offer.
    if (!prefill?.time || !prefill.endTime) return 1
    const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
    const h = (mins(prefill.endTime) - mins(prefill.time)) / 60
    return h > 0 ? DURATIONS.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a)) : 1
  })
  const [extras, setExtras] = useState<string[]>([])
  const [isPrivate, setIsPrivate] = useState(false)
  const [notes, setNotes] = useState("")
  // Someone else's organisation (optional): invoiced to it, with its VAT number (looked up on VIES, then saved).
  const [guestOrg, setGuestOrg] = useState("")
  const [guestVat, setGuestVat] = useState("")
  const [guestOrgSaved, setGuestOrgSaved] = useState<{ key: string; id: number } | null>(null)
  const [reviewing, setReviewing] = useState(false)
  // Which rooms are free for the chosen time, and their price (null: checking).
  const [avail, setAvail] = useState<Record<string, { available: boolean; reason?: string; price?: number; eur?: EurQuote }> | null>(null)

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
        setRoom((r) => r || roomSlugFor(prefill?.room, o.rooms) || (mode === "room" ? "" : o.rooms[0]?.slug) || "")
        setCoworkItem((c) => c ?? o.cowork.item?.id ?? o.cowork.items?.[0]?.id ?? null)
        // Booking a room for anyone: euros by default (tokens at checkout), and their organisations to pick from.
        if ((o.test || o.eurOnly || mode === "cowork-monthly" || mode === "room") && o.eur?.available) chooseCurrency("eur")
        else if (mode === "room") fetchOrgs()
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const isGuest = mode === "room" ? forGuest : mode.endsWith("guest")
  const isRoom = mode.startsWith("room")
  const euroPossible = !!options?.eur?.available && mode !== "cowork-guest"
  const inEur = euroPossible && currency === "eur"
  const org = orgs?.find((o) => o.id === orgId) ?? null

  function chooseCurrency(c: "tokens" | "eur") {
    setCurrency(c)
    setError(null)
    setRequestId(crypto.randomUUID())
    if (c === "eur" && orgs === null) fetchOrgs()
  }
  // The organisations come from Odoo: when it doesn't answer, say so (with a retry) rather than spin.
  function fetchOrgs() {
    setOrgsFailed(false)
    loadOrgs().then(gotOrgs).catch(() => setOrgsFailed(true))
  }
  function gotOrgs(list: Org[]) {
    setOrgs(list)
    // Booking a room for anyone starts with themselves; paying in euros otherwise with their organisation.
    setOrgId((id) => id ?? (mode === "room" ? (list.find((o) => o.self) ?? list[0]) : (list.find((o) => !o.self) ?? list[0]))?.id ?? null)
  }
  // "room": the end follows the start and the duration.
  useEffect(() => {
    if (mode === "room") setEndTime(plusHours(time, duration))
  }, [mode, time, duration])
  const bookingNotes = mode === "room" ? roomNotes({ people, extras, isPrivate, notes: [forGuest && guestOrg.trim() ? `Guest's organisation: ${guestOrg.trim()}` : "", notes].filter(Boolean).join("\n") }) : ""

  // "room": which rooms are free for the chosen day and times (asked again when they change).
  useEffect(() => {
    if (mode !== "room" || !options) return
    if (!endTime || endTime <= time || !/:(00|30)$/.test(time) || !/:(00|30)$/.test(endTime)) return setAvail({})
    let stale = false
    setAvail(null)
    const t = setTimeout(() => {
      const span = { start: brusselsIso(date, time), end: brusselsIso(date, endTime) }
      Promise.all(
        options.rooms.map((r) =>
          post("availability", { room: r.slug, ...span })
            .then((a) => [r.slug, { available: !!a.available, reason: a.reason as string | undefined, price: a.price as number, eur: a.eur as EurQuote | undefined }] as const)
            .catch((e: Error) => [r.slug, { available: false, reason: e.message }] as const),
        ),
      ).then((list) => !stale && setAvail(Object.fromEntries(list)))
    }, 350)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [mode, options, date, time, endTime])
  // The chosen room's price, from that check.
  useEffect(() => {
    if (mode !== "room") return
    const a = avail?.[room]
    setQuote(a?.available && a.price !== undefined ? { price: a.price, eur: a.eur } : null)
  }, [mode, avail, room])

  /** "Review order": everything checked (and someone else's organisation saved to invoice it), then the summary and payment. */
  async function review() {
    setError(null)
    const org = guestOrg.trim()
    if (forGuest && !guestName.trim()) return setError("What's your guest's name?")
    if (forGuest && org && !guestVat.trim()) return setError("We need the VAT number of your guest's organisation to invoice it.")
    if (forGuest && org && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guestEmail.trim())) return setError("Give your guest's email: the invoice for their organisation goes there.")
    if (!room) return setError("Choose a room.")
    const a = avail?.[room]
    if (!a) return setError("Still checking which rooms are free…")
    if (!a.available) return setError(a.reason || "That room isn't free then: choose another one or another time.")
    if (forGuest && org && euroPossible) {
      const key = `${org}|${guestVat.trim()}|${guestEmail.trim()}`
      if (guestOrgSaved?.key !== key) {
        setBusy(true)
        try {
          const { result } = await post("vat", { vat: guestVat })
          if (!result?.valid) throw new Error("That VAT number isn't valid on VIES (the EU's VAT check).")
          const ad = result.address ?? {}
          if (!ad.street || !ad.city) throw new Error("VIES has no address for that VAT number: add the organisation with “+ Add an organisation”, then book for it.")
          const { org: saved } = (await post("org", { name: org, vat: guestVat, email: guestEmail.trim(), street: ad.street, zip: ad.zip ?? "", city: ad.city, country: ad.country ?? "BE", billing: "no" })) as { org: Org }
          setOrgs((list) => [...(list ?? []).filter((o) => o.id !== saved.id), saved])
          setGuestOrgSaved({ key, id: saved.id })
          setOrgId(saved.id)
        } catch (e) {
          setBusy(false)
          return setError((e as Error).message)
        }
        setBusy(false)
      } else setOrgId(guestOrgSaved.id)
    } else if (forGuest && !org && guestOrgSaved && orgId === guestOrgSaved.id) setOrgId(orgs?.find((o) => o.self)?.id ?? null)
    setCredits(undefined)
    setRequestId(crypto.randomUUID())
    setReviewing(true)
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
          : await post("paybook", { requestId, room, start: brusselsIso(date, time), end: brusselsIso(date, endTime), title: title || (isGuest ? `${guestName}'s meeting` : "Meeting"), org: target, pay: method, ...(isGuest ? { guestName, guestEmail } : {}), ...(bookingNotes ? { notes: bookingNotes } : {}) })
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
        const r = await post("book", { requestId, room, start: brusselsIso(date, time), end: brusselsIso(date, endTime), title: title || (isGuest ? `${guestName}'s meeting` : "Meeting"), ...(isGuest ? { guestName, guestEmail } : {}), ...(bookingNotes ? { notes: bookingNotes } : {}) })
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
        onCancel={() => setView(mode === "room" ? "form" : "orgs")}
        onSaved={(saved) => {
          setOrgs((list) => [...(list ?? []).filter((o) => o.id !== saved.id), saved].sort((a, b) => Number(!!a.self) - Number(!!b.self)))
          setOrgId(saved.id)
          setView(mode === "room" ? "form" : "orgs")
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

  const field = (id: string, label: string, input: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {input}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
  const forLabel = forGuest ? [guestName.trim(), guestOrg.trim() && `(${guestOrg.trim()})`].filter(Boolean).join(" ") : org?.self ? "Myself" : (org?.name ?? "")

  /** "room": who it's for, when, which room, then the rest. */
  const roomForm = (o: Options) => (
    <>
      <div className="space-y-1.5">
        <Label>Book for</Label>
        {orgs === null && orgsFailed ? (
          <p className="text-sm text-destructive">
            Your organisations couldn&apos;t be loaded: the invoicing system didn&apos;t answer.{" "}
            <button type="button" className="font-medium underline" onClick={fetchOrgs}>Try again</button>
          </p>
        ) : orgs === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Book for">
            {[...orgs.filter((x) => x.self), ...orgs.filter((x) => !x.self)].map((x) => {
              const on = !forGuest && orgId === x.id
              return (
                <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => (setForGuest(false), setOrgId(x.id), setCredits(undefined), setRequestId(crypto.randomUUID()))} className={`rounded-xl border-2 px-3 py-1.5 text-left text-sm transition max-w-full ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}>
                  <span className="block truncate font-medium text-foreground">{x.self ? "Myself" : x.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.self ? x.name : x.vat || "No VAT number"}</span>
                </button>
              )
            })}
            <button type="button" onClick={() => (setEditing(null), setView("org-edit"))} className="rounded-xl border-2 px-3 py-1.5 text-left text-sm transition border-dashed border-border font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground">
              + Add an organisation
            </button>
            <button type="button" role="radio" aria-checked={forGuest} onClick={() => (setForGuest(true), setRequestId(crypto.randomUUID()))} className={`rounded-xl border-2 px-3 py-1.5 text-left text-sm transition font-medium ${forGuest ? "border-primary bg-primary/10 text-foreground" : "border-dashed border-border text-muted-foreground hover:border-primary/60 hover:text-foreground"}`}>
              + Someone else
            </button>
          </div>
        )}
      </div>

      {forGuest && (
        <div className="space-y-3 rounded-xl bg-muted/50 p-3">
          {field("guest-name", "Their name", <Input id="guest-name" value={guestName} maxLength={60} autoComplete="off" onChange={(e) => setGuestName(e.target.value)} />)}
          {field(
            "guest-email",
            guestOrg.trim() ? "Their email" : "Their email (optional)",
            <Input id="guest-email" type="email" value={guestEmail} maxLength={200} autoComplete="off" onChange={(e) => setGuestEmail(e.target.value)} />,
            guestOrg.trim() ? "We send them the instructions to come in (you're in cc) and the invoice for their organisation." : "With an email, we send them the instructions to come in and cc you. Without, you get a link to share.",
          )}
          {field("guest-org", "Their organisation (optional)", <Input id="guest-org" value={guestOrg} maxLength={120} autoComplete="off" onChange={(e) => setGuestOrg(e.target.value)} />, guestOrg.trim() ? undefined : "Without one, we invoice you.")}
          {guestOrg.trim() &&
            field("guest-vat", "Its VAT number", <Input id="guest-vat" value={guestVat} maxLength={20} autoComplete="off" placeholder="e.g. BE0123456789" onChange={(e) => setGuestVat(e.target.value.toUpperCase())} />, "Needed to invoice the organisation.")}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">{field("date", "Date", <Input id="date" type="date" value={date} min={todayInBrussels()} onChange={(e) => (setDate(e.target.value), roomTimesChanged())} />)}</div>
        {field("start", "From", <Input id="start" type="time" step={1800} value={time} onChange={(e) => (setTime(e.target.value), roomTimesChanged())} />)}
        {field(
          "duration",
          "Duration",
          <select id="duration" value={duration} onChange={(e) => (setDuration(Number(e.target.value)), roomTimesChanged())} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
            {DURATIONS.map((h) => (
              <option key={h} value={h}>
                {hoursText(h)}
              </option>
            ))}
          </select>,
        )}
        <p className="col-span-2 -mt-1 text-xs text-muted-foreground">Until {endTime}</p>
        <div className="col-span-2">{field("people", "Number of people", <Input id="people" type="number" inputMode="numeric" min={1} max={500} value={people} onChange={(e) => setPeople(e.target.value)} />)}</div>
      </div>

      <div className="space-y-1.5">
        <Label>Room</Label>
        {avail === null ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking which rooms are free…
          </p>
        ) : (
          <div className="grid gap-2" role="radiogroup" aria-label="Room">
            {o.rooms.map((r) => {
              const a = avail[r.slug]
              const on = room === r.slug
              const tooSmall = !!r.capacity && Number(people) > r.capacity
              const cost = !a?.available ? null : inEur ? (a.eur ? <EurPrice q={a.eur} /> : null) : a.price !== undefined ? tokens(a.price) : null
              return (
                <button key={r.slug} type="button" role="radio" aria-checked={on} disabled={!a?.available} onClick={() => (setRoom(r.slug), setCredits(undefined), setRequestId(crypto.randomUUID()))} className={`flex items-center justify-between gap-3 rounded-xl border-2 p-3 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}>
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground">{r.name}</span>
                    <span className={`block text-xs ${tooSmall ? "text-destructive" : "text-muted-foreground"}`}>{a && !a.available ? a.reason || "Not free then" : r.capacity ? `Up to ${r.capacity} ${r.capacity === 1 ? "person" : "people"}` : r.bookableFromNote || ""}</span>
                  </span>
                  {cost && <span className="shrink-0 text-right font-medium text-foreground">{cost}</span>}
                </button>
              )
            })}
            {!Object.keys(avail).length && <p className="text-sm text-muted-foreground">Rooms are booked by half hours: start on :00 or :30.</p>}
          </div>
        )}
      </div>

      {field("title", "What for", <Input id="title" value={title} maxLength={100} placeholder="e.g. Workshop" onChange={(e) => setTitle(e.target.value)} />)}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Options</legend>
        <div className="grid grid-cols-2 gap-2">
          {ROOM_OPTIONS.map((x) => (
            <label key={x} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={extras.includes(x)} onChange={(e) => setExtras((l) => (e.target.checked ? [...l, x] : l.filter((y) => y !== x)))} className="h-4 w-4 accent-[var(--primary)]" />
              {x}
            </label>
          ))}
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Private event (not on the public calendar)
          </label>
        </div>
        <p className="text-xs text-muted-foreground">The options you select are charged separately, based on the number of people.</p>
      </fieldset>
      {field("notes", "Additional notes", <textarea id="notes" value={notes} maxLength={800} rows={3} onChange={(e) => setNotes(e.target.value)} placeholder="Anything we should know or prepare" className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />)}
    </>
  )

  /** "room": what they're about to book, before paying. */
  const roomReview = () => {
    const rows: Array<[string, string]> = [
      ["For", forLabel],
      ["Room", roomInfo?.name ?? room],
      ["When", whenText(brusselsIso(date, time), brusselsIso(date, endTime))],
      ["People", people && Number(people) > 0 ? String(Number(people)) : ""],
      ["What for", title.trim()],
      ["Options", [...extras, isPrivate ? "Private event" : ""].filter(Boolean).join(", ")],
      ["Notes", notes.trim()],
    ]
    return (
      <>
        <dl className="divide-y divide-border rounded-xl border border-border text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex gap-3 px-3 py-2">
                <dt className="w-20 shrink-0 text-muted-foreground">{k}</dt>
                <dd className="min-w-0 flex-1 whitespace-pre-line break-words text-foreground">{v}</dd>
              </div>
            ))}
        </dl>
        {extras.length > 0 && <p className="text-xs text-muted-foreground">The options are charged separately, based on the number of people.</p>}
      </>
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
          {euroPossible && !options.test && !options.eurOnly && mode !== "cowork-monthly" && mode !== "room" && (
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

          {!inEur && options.hasWallet === false && (mode !== "room" || reviewing) && <p className="text-sm text-destructive">You don&apos;t have a token wallet yet: ask Elinor on Discord to set one up.</p>}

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
                      <span className="block text-xs text-muted-foreground">{inEur && options.eur?.cowork[i.id] ? `${eur(options.eur.cowork[i.id].untaxed)} + VAT` : tokens(i.price)}</span>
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


          {mode === "room" && !reviewing && roomForm(options)}

          {mode === "room" && reviewing && roomReview()}

          {isRoom && mode !== "room" && (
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


          {mode !== "cowork-me" && mode !== "cowork-monthly" && mode !== "room" && (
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

          {isRoom && mode !== "room" && (
            <div className="space-y-1.5">
              <Label htmlFor="title">What for</Label>
              <Input id="title" value={title} maxLength={100} placeholder={isGuest ? "e.g. Team meeting" : "e.g. Workshop"} onChange={(e) => setTitle(e.target.value)} />
            </div>
          )}


          {isGuest && mode !== "room" && (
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

          {mode === "room" && reviewing && euroPossible && !options.test && !options.eurOnly && (
            <div className="space-y-1.5">
              <Label>Pay with</Label>
              <div className="grid grid-cols-2 rounded-full border border-border p-1 text-sm" role="radiogroup" aria-label="Pay with">
                {(["eur", "tokens"] as const).map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => chooseCurrency(c)} className={`min-h-9 rounded-full font-medium transition ${currency === c ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`}>
                    {c === "tokens" ? "Tokens" : "Euros"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {inEur && eurQuote && (mode !== "room" || reviewing) && (
            <>
              <EurSummary quote={eurQuote} label={eurLabel} />
              {/* Booking for themselves or an organisation: that's who we invoice. For someone else: they choose. */}
              {(mode !== "room" || isGuest) && <InvoiceToRow org={org} onClick={() => orgs && setView("orgs")} />}
            </>
          )}

          {!inEur && price !== undefined && (mode !== "room" || reviewing) && (
            <div className="rounded-xl bg-muted p-3 text-sm">
              <p className="font-semibold text-foreground">Cost: {tokens(price)}</p>
              {!enough && <p className="mt-1 text-destructive">You don&apos;t have enough tokens for this. You can /claim tokens for a contribution on Discord.</p>}
              <p className="mt-1 text-xs text-muted-foreground">{isRoom ? options.terms.room : mode === "cowork-me" ? chosenCowork?.terms : options.terms.cowork}</p>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={mode === "room" && reviewing ? () => (setError(null), setReviewing(false)) : onClose} disabled={busy || payBusy !== null}>
              {mode === "room" && reviewing ? "Back" : "Cancel"}
            </Button>
            {mode === "room" && !reviewing ? (
              <Button onClick={review} disabled={busy || orgs === null}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Review order
              </Button>
            ) : isRoom && !quote ? (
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

/** A price in euros as the website states them: before VAT, the list price struck through when members get a discount. */
function EurPrice({ q }: { q: EurQuote }) {
  const list = q.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0)
  return (
    <span className="block">
      {q.discount > 0 && <span className="mr-1.5 text-xs text-muted-foreground line-through">{eur(list)}</span>}
      {eur(q.untaxed)} <span className="text-xs font-normal text-muted-foreground">+ VAT</span>
      {q.discount > 0 && <span className="block text-xs font-normal text-muted-foreground">members −{q.discount}%</span>}
    </span>
  )
}
