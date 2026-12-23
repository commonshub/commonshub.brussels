"use client"

import Link from "next/link"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { ExternalLink, Users } from "lucide-react"
import type React from "react"

import { TabletBoard } from "@/components/tablet/tablet-board"
import { getProxiedImageUrl } from "@/lib/image-proxy"
import type { TabletData } from "@/lib/tablet-data"
import { hubStore, useHubStore } from "@/components/hub/hub-store"
import { withLocal } from "@/components/hub/hub-local"
import { dayKey } from "@/lib/events-board-format"
import { actionTemplate, commentTemplate, COMMUNITY_RELAYS, presenceTemplate, taskTemplate, TASKLIST_RELAYS, type CheckIn, type Template } from "@/lib/hub-events"
import { andList, isMine, orderTodos, personKey, type HubEvent, type HubPerson, type HubShift, type HubTask, type HubToday, type HubUpcoming, type HubVisitor } from "@/lib/hub-types"

/**
 * "Today at the Commons Hub": who is in the space, what is on, who is on
 * shift, the hub's todos, and three big actions (sign up for a shift, record
 * a contribution, thank someone). Someone who just came in (through the door,
 * or "I'm here") is welcomed home for five minutes, with who else is around
 * and a todo to pick up; tapping anyone shows who they are, to go and say hi.
 *
 * Two modes:
 * - `tablet` (/tablet, the hub's tablet): anyone standing there picks who
 *   they are, from the people in the space today first;
 * - `me` (/today, a member signed in): every action is theirs, nobody asks.
 */

const TZ = "Europe/Brussels"
const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ })
const dayLabel = (day: string, today: string) => {
  if (day === today) return "Today"
  const d = new Date(`${day}T12:00:00Z`)
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  if (day === tomorrow) return "Tomorrow"
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const IDLE_MS = 60_000
const POLL_MS = 20_000

type Mode = "tablet" | "me"
/** What signing up as a steward is for: an event, or a shift under way, or a new one. */
type StewardTarget = Pick<HubEvent, "title" | "rooms" | "shift" | "reward"> & { eyebrow?: string }
type Sheet =
  | { kind: "todo"; id: string }
  /** with: you marked it done already (on /today), now who did it with you. */
  | { kind: "done"; task: HubTask; with?: boolean }
  | { kind: "claim"; task: HubTask }
  | { kind: "add"; title: string }
  | { kind: "contribution" }
  | { kind: "thanks" }
  | { kind: "checkin"; other?: boolean }
  | { kind: "events" }
  | { kind: "event"; event: HubEvent; from?: "events" }
  | { kind: "steward"; event: StewardTarget }
  | { kind: "profile"; visitor: HubVisitor }
  | { kind: "pair" }
  | { kind: "shifts" }

const PALETTE = ["#F6C9A8", "#CFE5C8", "#E8D3F0", "#F3E2A6", "#BFE3E0", "#C8D9F2", "#F2C8D3", "#D6E4C2"]
const tint = (name: string) => PALETTE[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length]

/**
 * Always through this site's own proxy, by path: the absolute form is built from an address only the
 * server knows, so a photo drawn in the browser (a profile, a new arrival) pointed nowhere.
 */
const photoUrl = (src: string) => getProxiedImageUrl(src, undefined, { relative: true })

/** A QR code as inline SVG, drawn in the browser. */
function useQr(url: string | null | undefined) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    setQr(null)
    if (!url) return
    let on = true
    import("qrcode")
      .then((q) => q.toString(url, { type: "svg", margin: 0, color: { dark: "#2B1E1C", light: "#FFFFFF" } }))
      .then((svg) => on && setQr(svg))
      .catch(() => {})
    return () => {
      on = false
    }
  }, [url])
  return qr
}

function Avatar({ name, src, size = 56 }: { name: string; src?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false)
  const img = useRef<HTMLImageElement>(null)
  // An image that failed before the page came alive fired its error unheard: decode() says so
  // (it waits for one still loading, and only fails for a broken one; Safari reports `complete` too early to trust).
  useEffect(() => {
    setBroken(false)
    let on = true
    img.current?.decode().catch(() => {
      // decode() also fails for an image that is merely still loading (a large avatar on the tablet):
      // ask again with a fresh image, and only give up when that one fails too.
      if (!on || !src || !img.current || img.current.naturalWidth > 0) return
      const probe = new Image()
      probe.onerror = () => on && setBroken(true)
      probe.src = photoUrl(src)
    })
    return () => {
      on = false
    }
  }, [src])
  // A photo that failed once (a slow connection) gets another chance a few seconds later.
  useEffect(() => {
    if (!broken || !src) return
    const t = setTimeout(() => {
      const probe = new Image()
      probe.onload = () => setBroken(false)
      probe.src = photoUrl(src)
    }, 4000)
    return () => clearTimeout(t)
  }, [broken, src])
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) }
  if (src && !broken) return <img ref={img} src={photoUrl(src)} alt="" onError={() => setBroken(true)} className="shrink-0 rounded-full object-cover" style={style} />
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full font-semibold text-[#2B1E1C]" style={{ ...style, background: tint(name) }}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  )
}

/** While a modal is open, the page behind stays put: only the modal scrolls. */
function useScrollLock() {
  useEffect(() => {
    const { overflow } = document.body.style
    const html = document.documentElement.style.overflow
    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = overflow
      document.documentElement.style.overflow = html
    }
  }, [])
}

const toPerson = (v: { discordId?: string; name: string }): HubPerson => (v.discordId ? { discordId: v.discordId, name: v.name } : { name: v.name })
const samePerson = (a: HubPerson, b: HubPerson) => (a.discordId || b.discordId ? a.discordId === b.discordId : a.name.toLowerCase() === b.name.toLowerCase())

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    return res.ok ? { ok: true, ...data } : { ok: false, error: data.error || "That didn't go through, please try again" }
  } catch {
    return { ok: false, error: "No connection, please try again" }
  }
}

// ── who is doing it ─────────────────────────────────────────────────────────

/**
 * Pick one or more people: today's people in the space first, then anyone
 * from the community (name search), or, when `guests`, a typed name.
 */
const TILE = 76
const TILE_GAP = 16

/**
 * Who is in: as many per row as the width holds (four on a phone), at most two rows; more than
 * that scroll sideways, in two rows read left to right.
 */
function PeopleGrid({ tiles, children }: { tiles: number; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null)
  const [fit, setFit] = useState(4)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    // Not laid out yet (a hidden tab): keep the last count.
    const measure = () => el.clientWidth > 0 && setFit(Math.max(1, Math.floor((el.clientWidth - 8 + TILE_GAP) / (TILE + TILE_GAP))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const columns = tiles <= 2 * fit ? Math.min(tiles, fit) : Math.ceil(tiles / 2)
  return (
    <ul ref={ref} aria-label="In the space today" style={{ gridTemplateColumns: `repeat(${columns}, ${TILE}px)`, columnGap: TILE_GAP }} className="-mx-1 grid gap-y-3 overflow-x-auto overscroll-x-contain px-1 pb-2">
      {children}
    </ul>
  )
}

function PeoplePicker({ visitors, value, onChange, multi, guests = true, label }: { visitors: HubVisitor[]; value: HubPerson[]; onChange: (p: HubPerson[]) => void; multi?: boolean; guests?: boolean; label?: string }) {
  const [q, setQ] = useState("")
  const [found, setFound] = useState<Array<{ id: string; displayName: string; avatar: string | null }>>([])
  const choices = guests ? visitors : visitors.filter((v) => v.discordId)
  // The name field only shows once "Someone else" is tapped (straight away when there is nobody to tap).
  const [typing, setTyping] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const showField = typing || choices.length === 0
  const on = (p: HubPerson) => value.some((x) => samePerson(x, p))
  const toggle = (p: HubPerson) => onChange(on(p) ? value.filter((x) => !samePerson(x, p)) : multi ? [...value, p] : [p])
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return setFound([])
    const t = setTimeout(() => {
      fetch(`/api/tablet/members?q=${encodeURIComponent(term)}`)
        .then((r) => r.json())
        .then((d: { members?: typeof found }) => setFound(d.members ?? []))
        .catch(() => setFound([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  const extra = value.filter((p) => !choices.some((v) => samePerson(toPerson(v), p)))
  return (
    <div className="flex flex-col gap-3">
      {label && <p className="text-sm text-[#60514F]">{label}</p>}
      {choices.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {choices.map((v) => {
            const p = toPerson(v)
            const selected = on(p)
            return (
              <button key={v.key} type="button" onClick={() => toggle(p)} aria-pressed={selected} className={`press flex min-h-[60px] items-center gap-3 rounded-2xl border-2 px-3 text-left font-semibold ${selected ? "border-[#2B1E1C] bg-[#FAF4EF]" : "border-[#EFE2D8] bg-white"}`}>
                <Avatar name={v.name} src={v.avatar} size={40} />
                <span className="truncate">{v.name}</span>
              </button>
            )
          })}
          <button
            type="button"
            aria-expanded={typing}
            onClick={() => {
              setTyping(!typing)
              if (typing) setQ("")
              // Focus within the tap, so the tablet's keyboard opens.
              else setTimeout(() => field.current?.focus(), 0)
            }}
            className={`press flex min-h-[60px] items-center gap-3 rounded-2xl border-2 px-3 text-left font-semibold ${typing ? "border-[#2B1E1C] bg-[#FAF4EF]" : "border-dashed border-[#D9C7BA] bg-white"}`}
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFE2D8] text-lg font-semibold text-[#60514F]">
              ?
            </span>
            <span className="truncate">Someone else</span>
          </button>
        </div>
      )}
      {extra.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {extra.map((p) => (
            <button key={p.discordId ?? p.name} type="button" onClick={() => toggle(p)} className="flex h-11 items-center gap-2 rounded-full border-2 border-[#2B1E1C] bg-[#FAF4EF] px-4 font-semibold">
              {p.name}
              {!p.discordId && <span className="text-sm font-normal text-[#60514F]">guest</span>}
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      {showField && (
        <label className="flex flex-col gap-1.5">
          <span className={choices.length ? "sr-only" : "text-sm font-semibold"}>Their name</span>
          <input ref={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name" className="h-14 rounded-xl border-2 border-[#EFE2D8] px-4 text-lg outline-none focus:border-[#2B1E1C]" />
        </label>
      )}
      {showField && q.trim().length >= 2 && (
        <div role="listbox" className="flex flex-col overflow-hidden rounded-xl border-2 border-[#EFE2D8]">
          {found.map((m) => (
            <button key={m.id} type="button" role="option" aria-selected={on({ discordId: m.id, name: m.displayName })} onClick={() => (toggle({ discordId: m.id, name: m.displayName }), setQ(""), setTyping(false))} className="flex h-14 items-center gap-3 border-b border-[#EFE2D8] bg-white px-4 text-left font-semibold last:border-0">
              <Avatar name={m.displayName} src={m.avatar} size={34} />
              {m.displayName}
              <span className="ml-auto text-sm font-normal text-[#60514F]">member</span>
            </button>
          ))}
          {guests && (
            <button type="button" onClick={() => (toggle({ name: q.trim() }), setQ(""), setTyping(false))} className="flex h-14 items-center gap-3 bg-[#FAF4EF] px-4 text-left font-semibold">
              <span aria-hidden="true" className="text-xl">+</span>
              {`“${q.trim()}” as a guest`}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── the building blocks ─────────────────────────────────────────────────────

/**
 * What someone was writing when a tap beside the modal closed it: kept for a
 * few seconds, so that opening it again brings it back. Short on purpose: on
 * the hub's tablet the next person is someone else.
 */
const DRAFT_MS = 15_000
const draftKey = (kind: string) => `chb-hub-draft-${kind}`
function keepDraft(kind: string, draft: object) {
  try {
    localStorage.setItem(draftKey(kind), JSON.stringify({ at: Date.now(), draft }))
    setTimeout(() => {
      try {
        const kept = JSON.parse(localStorage.getItem(draftKey(kind)) ?? "null")
        if (kept && Date.now() - kept.at >= DRAFT_MS) localStorage.removeItem(draftKey(kind))
      } catch {}
    }, DRAFT_MS + 500)
  } catch {}
}
function keptDraft<T>(kind: string): T | null {
  try {
    const kept = JSON.parse(localStorage.getItem(draftKey(kind)) ?? "null")
    return kept && Date.now() - kept.at < DRAFT_MS ? (kept.draft as T) : null
  } catch {
    return null
  }
}
function dropDraft(kind: string) {
  try {
    localStorage.removeItem(draftKey(kind))
  } catch {}
}
type ContributionDraft = { title: string; minutes: number | null; people: HubPerson[]; step: 1 | 2 }
type ThanksDraft = { to: HubPerson[]; message: string; from: HubPerson[]; step: 1 | 2 }

/** "We kept what you were writing", with a way to start from nothing (it may be someone else's). */
function Restored({ onStartOver }: { onStartOver: () => void }) {
  return (
    <p className="-mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FFF4D6] px-4 py-2 text-sm">
      <span>We kept what you were writing.</span>
      <button type="button" onClick={onStartOver} className="press rounded-lg font-semibold text-[#B83300]">
        Start over
      </button>
    </p>
  )
}

/**
 * `onDismiss`: a tap beside the modal, when that is not the same as closing it with the ×.
 * `tall`: always the full height, for a list that filters or loads: nothing jumps as its content changes.
 */
function Modal({ title, eyebrow, onClose, onDismiss, children, wide, tall }: { title: string; eyebrow?: string; onClose: () => void; onDismiss?: () => void; children: React.ReactNode; wide?: boolean; tall?: boolean }) {
  useScrollLock()
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#2B1E1C]/70 sm:items-center sm:p-6" onClick={onDismiss ?? onClose}>
      <section role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={`flex max-h-[92dvh] w-full flex-col gap-5 overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 text-[#2B1E1C] sm:rounded-3xl sm:p-8 ${wide ? "max-w-3xl" : "max-w-2xl"} ${tall ? "h-[92dvh]" : ""}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            {eyebrow && <p className="text-sm font-semibold uppercase tracking-wider text-[#B83300]">{eyebrow}</p>}
            <h2 className="font-display text-2xl font-bold sm:text-3xl">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FAF4EF] text-2xl">
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}

function Big({ onClick, disabled, children, tone = "ink" }: { onClick: () => void; disabled?: boolean; children: React.ReactNode; tone?: "ink" | "orange" | "green" | "teal" }) {
  const bg = { ink: "bg-[#2B1E1C]", orange: "bg-[#FF4C02]", green: "bg-[#1E6B45]", teal: "bg-[#104E64]" }[tone]
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`press h-16 w-full rounded-2xl px-6 text-xl font-bold text-white disabled:opacity-50 ${bg}`}>
      {children}
    </button>
  )
}

/** On the member dashboard (HubHome embedded), the cards look like the dashboard's own. */
const Embedded = createContext(false)
const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => {
  const embedded = useContext(Embedded)
  return <section className={`rounded-2xl bg-white ${embedded ? "border border-border p-5" : "p-5 sm:p-6"} ${className}`}>{children}</section>
}
const H2 = ({ children }: { children: React.ReactNode }) => {
  const embedded = useContext(Embedded)
  return <h2 className={embedded ? "flex items-center gap-2 text-lg font-bold" : "font-display text-xl font-semibold sm:text-2xl"}>{children}</h2>
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} className={`press min-h-12 rounded-xl border-2 px-3 font-semibold sm:px-4 ${selected ? "border-[#2B1E1C] bg-[#FAF4EF]" : "border-[#EFE2D8] bg-white"}`}>
      {children}
    </button>
  )
}

// ── what people do here: signed on this device, shown at once, sent in the background ──

type Toast = { text: string; action?: { label: string; onClick: () => void }; error?: boolean; undo?: () => void }
type Say = (text: string, action?: Toast["action"], error?: boolean, undo?: Toast["undo"]) => void
type HubActions = {
  add: (title: string, by: HubPerson | undefined, assignee?: HubPerson) => void
  claim: (t: HubTask, person: HubPerson, toast?: string) => void
  done: (t: HubTask, people: HubPerson[], toast: string, action?: Toast["action"]) => void
  /** Marked done by mistake: open again. */
  undone: (t: HubTask, by?: HubPerson) => void
  /** Not on it after all: anyone can take it. */
  unclaim: (t: HubTask, by?: HubPerson) => void
  comment: (t: HubTask, text: string, by?: HubPerson) => void
  remove: (t: HubTask, by?: HubPerson) => void
  contribution: (title: string, picked: HubTask | undefined, people: HubPerson[], minutes: number | null) => void
  checkIn: (person: HubPerson, toast: string) => void
  checkOut: (person: HubPerson, toast: string) => void
}

/** Saved on this device, not on the network yet: says so, quietly (it catches up by itself). */
function SyncPill({ count, online }: { count: number; online: boolean }) {
  return (
    <div role="status" className="pointer-events-none fixed left-3 top-3 z-[55] rounded-full bg-[#2B1E1C]/80 px-3 py-1 text-xs font-semibold text-white">
      {online ? `Syncing ${plural(count, "change")}…` : count ? `Offline · ${plural(count, "change")} saved here` : "Offline"}
    </div>
  )
}

function ToastBar({ toast, className, onAction }: { toast: Toast; className: string; onAction: () => void }) {
  return (
    <div role="status" className={`fixed inset-x-4 z-[60] mx-auto flex max-w-md flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl px-5 py-4 text-center text-lg font-semibold text-white shadow-lg ${toast.error ? "bg-[#B83300]" : "bg-[#1E6B45]"} ${className}`}>
      <span>{toast.text}</span>
      {toast.undo && (
        <button type="button" onClick={toast.undo} className="press h-11 shrink-0 rounded-xl border-2 border-white/70 px-4 font-semibold">
          Undo
        </button>
      )}
      {toast.action && (
        <button type="button" onClick={onAction} className="press h-11 shrink-0 rounded-xl border-2 border-white/70 px-4 font-semibold">
          {toast.action.label}
        </button>
      )}
    </div>
  )
}

// ── a todo, opened: its details (comments, as on tasklist.sh), take it, mark it done, delete it ──

const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" })

function TodoSheet({ task, data, mode, me, close, open, hub, markMine, mine }: { task: HubTask; data: HubToday; mode: Mode; me?: HubPerson; close: () => void; open: (s: Sheet) => void; hub: HubActions; markMine: (t: HubTask) => void; mine: boolean }) {
  const canAct = mode === "me" ? !!me : data.trusted
  const [text, setText] = useState("")
  const [by, setBy] = useState<HubPerson[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const comments = task.comments ?? []
  function comment() {
    const body = text.replace(/\r\n?/g, "\n").trim()
    if (!body) return
    setText("")
    hub.comment(task, body, me ?? (mode === "tablet" ? by[0] : undefined))
  }
  function remove() {
    hub.remove(task, me)
  }

  return (
    <Modal eyebrow="To do" title={task.title} onClose={close}>
      <p className="-mt-3 text-[#60514F]">
        {task.createdBy ? `Added by ${task.createdBy}, ` : "Added "}
        {when(task.createdAt)}
        {task.done ? ` · done${task.doneBy.length ? ` by ${andList(task.doneBy)}` : ""}` : task.assignee ? ` · ${mine ? "you're" : `${task.assignee} is`} on it` : ""}
      </p>

      {!task.done && canAct && (
        <div className="grid grid-cols-2 gap-2">
          {!mine && (
            <Chip selected={false} onClick={() => (me ? hub.claim(task, me) : open({ kind: "claim", task }))}>
              {task.assignee ? "Take over" : "I'll do it"}
            </Chip>
          )}
          <Chip selected={false} onClick={() => (me ? markMine(task) : open({ kind: "done", task }))}>
            Mark as done
          </Chip>
          {task.assignee && (
            <Chip selected={false} onClick={() => hub.unclaim(task, me)}>
              {mine ? "I'm not on it" : `${task.assignee} isn't on it`}
            </Chip>
          )}
        </div>
      )}
      {task.done && canAct && (
        <div className="grid grid-cols-2 gap-2">
          <Chip selected={false} onClick={() => open({ kind: "done", task, with: mode === "me" })}>
            {mode === "me" ? "Did it with someone? Add them" : "Add who else did it"}
          </Chip>
          <Chip selected={false} onClick={() => hub.undone(task, me)}>
            Undo: it isn&apos;t done
          </Chip>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">Details</h3>
        {comments.length === 0 && <p className="text-[#60514F]">Nothing yet. Add what someone picking it up should know.</p>}
        <ul className="flex flex-col gap-3">
          {comments.map((c) => (
            <li key={c.id} className="rounded-2xl bg-[#FAF4EF] p-3">
              <p className="text-sm text-[#60514F]">
                <strong className="text-[#2B1E1C]">{c.by}</strong> · {when(c.at)}
              </p>
              <p className="mt-1 whitespace-pre-line break-words">{c.text}</p>
            </li>
          ))}
        </ul>
        {canAct && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              comment()
            }}
          >
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={3} aria-label="Add details or a comment" placeholder="Add details or a comment" className="w-full rounded-2xl border-2 border-[#EFE2D8] p-3 text-lg outline-none focus:border-[#2B1E1C]" />
            {mode === "tablet" && text.trim() && (
              <>
                <p className="text-sm text-[#60514F]">Who&apos;s writing? (Optional)</p>
                <PeoplePicker visitors={data.visitors} value={by} onChange={setBy} label="In the space today" />
              </>
            )}
            {text.trim() && (
              <button type="submit" className="press h-12 self-end rounded-xl bg-[#2B1E1C] px-5 font-semibold text-white">
                Add
              </button>
            )}
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE2D8] pt-4">
        {mode === "me" ? (
          <a href={data.tasklistUrl} target="_blank" rel="noreferrer" className="text-sm text-[#60514F] underline">
            Open on tasklist.sh
          </a>
        ) : (
          <span />
        )}
        {canAct &&
          (confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Delete this todo?</span>
              <button type="button" onClick={() => setConfirmDelete(false)} className="press h-11 rounded-xl border-2 border-[#EFE2D8] px-4 font-semibold">
                Keep it
              </button>
              <button type="button" onClick={remove} className="press h-11 rounded-xl bg-[#B83300] px-4 font-semibold text-white">
                Delete
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-semibold text-[#B83300] underline">
              Delete
            </button>
          ))}
      </div>
    </Modal>
  )
}

// ── the screen ──────────────────────────────────────────────────────────────

export function HubHome({ initial, mode, embedded = false }: { initial: HubToday; mode: Mode; embedded?: boolean }) {
  const [served, setData] = useState(initial)
  // What the site said, with this device's own events on top: what it signed shows at once, the todo list is folded here.
  const local = useHubStore()
  const data = useMemo(() => withLocal(served, local, served.me?.discordId), [served, local])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [newTodo, setNewTodo] = useState("")
  /** Focused in the same tap that opens a sheet, so the phone's keyboard comes up; the sheet's field then takes the focus. */
  const primer = useRef<HTMLInputElement>(null)
  const [now, setNow] = useState(initial.now)
  const me = mode === "me" ? data.me : undefined
  const canAct = mode === "me" ? !!me : data.trusted
  const lastTouch = useRef(Date.now())

  /** Refreshes answer out of order: an older answer never replaces a newer one. */
  const asked = useRef(0)
  const shown = useRef(0)
  const refresh = useCallback(async () => {
    const n = ++asked.current
    try {
      const res = await fetch("/api/hub/today", { cache: "no-store" })
      if (!res.ok || n < shown.current) return
      const fresh = (await res.json()) as HubToday
      if (n < shown.current) return
      shown.current = n
      setData(fresh)
    } catch {}
  }, [])

  useEffect(() => {
    // iOS Safari applies :active (the buttons' press) only once something listens to touches.
    const noop = () => {}
    document.addEventListener("touchstart", noop, { passive: true })
    return () => document.removeEventListener("touchstart", noop)
  }, [])

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 15_000)
    const poll = setInterval(refresh, POLL_MS)
    return () => (clearInterval(clock), clearInterval(poll))
  }, [refresh])

  // On the tablet: a minute untouched, and whatever was open closes, back to the home screen for the next person
  // (not the pairing code: that one waits for a steward's phone).
  useEffect(() => {
    if (mode !== "tablet") return
    const touch = () => (lastTouch.current = Date.now())
    window.addEventListener("pointerdown", touch)
    window.addEventListener("keydown", touch)
    const id = setInterval(() => {
      if (Date.now() - lastTouch.current <= IDLE_MS) return
      setSheet((s) => {
        if (!s || s.kind === "pair") return s
        window.scrollTo({ top: 0 })
        return null
      })
    }, 5_000)
    navigator.serviceWorker?.register("/tablet-sw.js", { scope: "/tablet" }).catch(() => {})
    if (data.trusted) fetch("/api/tablet/renew", { method: "POST" }).catch(() => {})
    return () => (window.removeEventListener("pointerdown", touch), window.removeEventListener("keydown", touch), clearInterval(id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const say = useCallback<Say>((text, action, error, undo) => {
    const t: Toast = { text, action, error, undo }
    setToast(t)
    setTimeout(() => setToast((x) => (x === t ? null : x)), undo ? 10_000 : action || error ? 8000 : 4000)
  }, [])

  /** What only the site can do (a thank-you on Discord): send it, then show the new state. */
  const act = useCallback(
    async (body: unknown, done: string) => {
      const r = await post("/api/hub/action", body)
      if (!r.ok) return r.error ?? "Please try again"
      setSheet(null)
      say(done)
      await refresh()
      return null
    },
    [refresh, say],
  )

  // The paired tablet's own key: the site vouches for it (again weekly), so its events count.
  useEffect(() => {
    if (mode !== "tablet" || !served.trusted || !local.pubkey) return
    const flag = `hub_device_vouched_${local.pubkey.slice(0, 16)}`
    try {
      const at = window.localStorage.getItem(flag)
      if (at && Date.now() - Date.parse(at) < 7 * 86_400_000) return
    } catch {}
    fetch("/api/tablet/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pubkey: local.pubkey }) })
      .then((r) => {
        if (r.ok) window.localStorage.setItem(flag, new Date().toISOString())
      })
      .catch(() => {})
  }, [mode, served.trusted, local.pubkey])

  const isMineTask = useCallback((t: HubTask) => !!me && isMine(t, { myTaskKey: data.myTaskKey, discordId: me.discordId, deviceKey: local.pubkey }), [data.myTaskKey, me, local.pubkey])

  const hub = useMemo<HubActions>(() => {
    const store = () => hubStore()
    const finish = (toast: string, action?: Toast["action"], undo?: () => void) => {
      setSheet(null)
      say(toast, action, false, undo)
    }
    /** The site tells #contributions, once the time to undo has passed (it also looks by itself: this only makes it prompt). */
    const tellSite = (done: string[] = []) => void post("/api/hub/action", { type: "todos", done }).catch(() => {})
    const task = (template: (at: number) => Template) => store().queue(template(store().nextAt()), TASKLIST_RELAYS)
    const presence = (kind: "in" | "out", person: HubPerson) => {
      const site = data.sitePubkey
      if (!site) throw new Error("The site's key is missing")
      const at = Date.now()
      const key = personKey(person)
      const payload = kind === "in" ? { key, name: person.name.trim().slice(0, 60), at, ...(person.discordId ? { discordId: person.discordId } : {}) } : { key, at }
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("")
      store().queue(presenceTemplate(kind, dayKey(at), store().encryptTo(site, payload), store().nextAt(), nonce), COMMUNITY_RELAYS, kind === "in" ? { checkin: payload as CheckIn } : { checkout: { key, at } })
    }
    const anyone = (p?: HubPerson): HubPerson => p ?? { name: "Someone at the hub" }
    const undone = (t: HubTask, by?: HubPerson) => {
      task((at) => actionTemplate(t.id, "undone", anyone(by), at))
      tellSite()
      finish(`Undone: “${t.title}” is back on the list.`)
    }
    return {
      add: (title, by, assignee) => {
        const e = task((at) => taskTemplate(title, anyone(by), at))
        if (assignee) task((at) => actionTemplate(e.id, "claim", assignee, at))
        finish("Added to the list. Thank you!")
      },
      claim: (t, person, toast) => {
        task((at) => actionTemplate(t.id, "claim", person, at))
        finish(toast ?? "It's yours, thank you!", undefined, () => {
          // Taken over by mistake: back to who was on it (known by their Discord account), else to nobody.
          const before = t.assignee && t.assigneeDiscordId ? { name: t.assignee, discordId: t.assigneeDiscordId } : null
          task((at) => (before ? actionTemplate(t.id, "claim", before, at) : actionTemplate(t.id, "unclaim", person, at)))
          finish(before ? `Back to ${before.name}.` : "Undone: anyone can take it.")
        })
      },
      unclaim: (t, by) => {
        task((at) => actionTemplate(t.id, "unclaim", anyone(by), at))
        finish("Back on the list: anyone can take it.")
      },
      done: (t, people, toast, action) => {
        // One "done" each, so each name shows; not again for someone already in.
        tellSite(people.filter((p) => !t.doneBy.includes(p.name)).map((p) => task((at) => actionTemplate(t.id, "done", p, at)).id))
        finish(toast, action, () => undone(t, people[0]))
      },
      undone,
      comment: (t, text, by) => {
        task((at) => commentTemplate(t.id, text, anyone(by), at))
        say("Added, thank you!")
      },
      remove: (t, by) => {
        task((at) => actionTemplate(t.id, "delete", anyone(by), at))
        finish(`Deleted: “${t.title}”`)
      },
      contribution: (title, picked, people, minutes) => {
        const time = minutes ? (minutes >= 60 ? ` (${+(minutes / 60).toFixed(1)} h)` : ` (${Math.round(minutes)} min)`) : ""
        const id = picked ? picked.id : task((at) => taskTemplate(`${title.trim()}${time}`, people[0], at)).id
        tellSite(people.map((p) => task((at) => actionTemplate(id, "done", p, at)).id))
        finish("Recorded. Thank you for contributing!")
      },
      checkIn: (person, toast) => {
        presence("in", person)
        finish(toast)
      },
      checkOut: (person, toast) => {
        presence("out", person)
        finish(toast)
      },
    }
  }, [data.sitePubkey, say])

  // ── welcome home ──
  const welcome = useWelcome(data, mode, now)

  // The upcoming events, fetched ahead (and every few minutes) so their list opens at once.
  useEffect(() => {
    // On the tablet, the shifts calendar too: this week and the next.
    const ahead = () => {
      fetchUpcoming(data.trusted)
      if (mode === "tablet") [0, 1].forEach((w) => fetchWeek(w))
    }
    ahead()
    const id = setInterval(ahead, 5 * 60_000)
    return () => clearInterval(id)
  }, [data.trusted, mode])

  const myVisit = me ? data.visitors.find((v) => samePerson(toPerson(v), me)) : undefined
  const meAsPerson = me ? toPerson(me) : undefined
  /** On /today: done by you, at once, and then the option to say who did it with you. */
  const markMine = useCallback(
    (t: HubTask) => {
      if (!me) return
      hub.done(t, [toPerson(me)], `Done, thank you! “${t.title}”`, { label: "With someone?", onClick: () => (setToast(null), setSheet({ kind: "done", task: t, with: true })) })
    },
    [me, hub],
  )

  /** On /today, a member also checks in someone who came in with them (the door didn't see them), as on the tablet. */
  const checkOtherTile = mode === "me" && canAct && !!myVisit && (
    <button type="button" onClick={() => setSheet({ kind: "checkin", other: true })} className="press flex w-[76px] flex-col items-center gap-1 text-center">
      <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-[#B9A79C] text-2xl font-light leading-none text-[#60514F]">
        +1
      </span>
      <span className="w-full text-sm font-semibold leading-tight">Check someone in</span>
    </button>
  )

  /** Checking in: an empty place among the people in the space. */
  const checkInTile = canAct && (mode === "tablet" || !myVisit) && (
    <button type="button" onClick={() => (meAsPerson ? hub.checkIn(meAsPerson, "Welcome! You're checked in for today.") : setSheet({ kind: "checkin" }))} className="press flex w-[76px] flex-col items-center gap-1 text-center">
      <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-[#B9A79C] text-3xl font-light leading-none text-[#60514F]">
        +
      </span>
      <span className="w-full text-sm font-semibold">Check in</span>
    </button>
  )

  // Latest arrival first, at most two rows that scroll sideways (the check-in tiles first, always in reach).
  const visitorsByArrival = [...data.visitors].sort((a, b) => b.arrivedAt - a.arrivedAt)
  const tiles = [checkInTile, checkOtherTile].filter(Boolean).length + visitorsByArrival.length
  const peopleList = (
    <>
      {tiles > 0 && (
        <PeopleGrid tiles={tiles}>
          {checkInTile && <li>{checkInTile}</li>}
          {checkOtherTile && <li>{checkOtherTile}</li>}
          {visitorsByArrival.map((v) => (
            <li key={v.key}>
              <button type="button" onClick={() => setSheet({ kind: "profile", visitor: v })} aria-label={`Get to know ${v.name}`} className="flex w-[76px] flex-col items-center gap-1 text-center">
                <Avatar name={v.name} src={v.avatar} size={64} />
                <span className="w-full truncate text-sm font-semibold">{v.name}</span>
                <span className="-mt-1 text-xs text-[#60514F]">{hm(v.arrivedAt)}</span>
              </button>
            </li>
          ))}
        </PeopleGrid>
      )}
      {data.visitors.length === 0 && <p className="text-[#60514F]">Nobody has come in yet today.</p>}
    </>
  )

  /** The dashboard's "Today at the hub": who is in (as /today's "In the space"), and today's events and bookings with their stewards. */
  const todayCard = (
    <Card className="flex flex-col gap-4">
      <H2>
        <Users className="h-5 w-5 text-[#B83300]" aria-hidden="true" /> Today at the hub
      </H2>
      {peopleList}
      {data.events.length > 0 && (
        <ul className="border-t border-[#EFE2D8]">
          {data.events.map((e) => {
            const steward = (eyebrow: string) => setSheet({ kind: "steward", event: { eyebrow, title: e.title, rooms: e.rooms, shift: e.shift, reward: e.reward } })
            return (
              <li key={e.id} className={`flex gap-3 border-b border-[#EFE2D8] py-3 last:border-b-0 ${e.cancelled || e.endMs <= data.now ? "opacity-50" : ""}`}>
                <span className="w-24 shrink-0 pt-0.5 text-sm font-semibold text-[#B83300]">
                  {hm(e.startMs)}–{hm(e.endMs)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1.5">
                    <button type="button" onClick={() => setSheet({ kind: "event", event: e })} className="min-w-0 text-left font-semibold hover:underline">
                      {e.title}
                    </button>
                    {e.url && (
                      <a href={e.url} target="_blank" rel="noopener noreferrer" aria-label={`${e.title}: the event's page`} className="mt-0.5 shrink-0 text-[#60514F] hover:text-[#B83300]">
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                  <span className="block text-sm text-[#60514F]">{[e.booking ? "Booking" : "Event", e.rooms.join(", ")].filter(Boolean).join(" · ")}</span>
                  {!e.noSteward && !e.cancelled && e.endMs > data.now && (e.stewards.length > 0 || e.needsSteward) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {e.stewards.length > 0 ? (
                        <>
                          <span className="text-sm text-[#1E5E3E]">{andList(e.stewards)} on shift</span>
                          {canAct && (
                            <button type="button" onClick={() => steward("Join the shift")} className="press rounded-full border-2 border-[#2B1E1C] px-3 py-1 text-sm font-semibold">
                              Join the shift
                            </button>
                          )}
                        </>
                      ) : (
                        <button type="button" disabled={!canAct} onClick={() => steward("Sign up for a shift")} className="press rounded-full border-2 border-dashed border-[#E0712F] bg-[#FDECE2] px-3 py-1 text-sm font-semibold text-[#B83300] disabled:opacity-60">
                          Steward needed · sign up{e.reward ? ` (+${e.reward} tokens)` : ""}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )

  const shiftsCard = (
    <>
          {/* On shift today */}
          <Card className="flex flex-col gap-3">
            <H2>On shift today</H2>
            <ShiftsToday
              data={data}
              onEvent={(event) => setSheet({ kind: "event", event })}
              onPerson={(p) => {
                // In the space today: their full profile. Otherwise what the shift says about them.
                const key = personKey(p.discordId ? { discordId: p.discordId, name: p.name } : { name: p.name })
                setSheet({ kind: "profile", visitor: data.visitors.find((v) => v.key === key) ?? { key, name: p.name, avatar: p.avatar, arrivedAt: 0, guest: false, ...(p.discordId ? { discordId: p.discordId } : {}) } })
              }}
            />
            {canAct ? (
              <button
                type="button"
                onClick={() => {
                  if (data.joinShift) {
                    const j = data.joinShift
                    return setSheet({ kind: "steward", event: { eyebrow: "Join the shift", title: `Join ${andList(j.names)}`, rooms: [], shift: j, reward: j.hours * data.rewardPerHour } })
                  }
                  const g = data.gaps[0]
                  const e = g && data.events.find((x) => x.needsSteward && x.startMs < g.endMs && x.endMs > g.startMs)
                  const shift = g ? g.shift : data.startShift
                  setSheet({ kind: "steward", event: { eyebrow: "Sign up for a shift", title: e ? e.title : "Steward the hub", rooms: e ? e.rooms : [], shift, reward: shift.hours * data.rewardPerHour } })
                }}
                className="press mt-auto self-start rounded-lg font-semibold text-[#B83300]"
              >
                {data.joinShift ? "Join the shift →" : "Sign up for a shift →"}
              </button>
            ) : (
              mode === "tablet" ? (
                <button type="button" onClick={() => setSheet({ kind: "shifts" })} className="press mt-auto self-start rounded-lg font-semibold text-[#B83300]">
                  See the shifts →
                </button>
              ) : (
                <Link href="/shifts" className="mt-auto self-start font-semibold text-[#B83300]">
                  See the shifts →
                </Link>
              )
            )}
          </Card>
    </>
  )
  const todosCard = (
    <>
        {/* To do */}
        <Card className="flex flex-col gap-1">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <H2>To do</H2>
              <p className="text-[#60514F]">Pick up a task, contribute to the hub, get tokens</p>
            </div>
          </div>
          {data.todosUnavailable && <p className="text-[#60514F]">The todo list can&apos;t be reached right now.</p>}
          <ul>
            {canAct && !data.todosUnavailable && (
              <li className="border-t border-[#EFE2D8] py-2">
                <form
                  className="flex min-h-[56px] items-center gap-4"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (newTodo.trim().length < 3) return
                    setSheet({ kind: "add", title: newTodo.trim() })
                  }}
                >
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-[2.5px] border-dashed border-[#C9BDB3] text-xl text-[#8A857D]">
                    +
                  </span>
                  <input
                    value={newTodo}
                    onChange={(e) => setNewTodo(e.target.value)}
                    maxLength={300}
                    enterKeyHint="done"
                    aria-label="Add a todo"
                    placeholder="Add a new todo"
                    className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-[#8A857D]"
                  />
                  {newTodo.trim().length >= 3 && (
                    <button type="submit" className="press h-11 shrink-0 rounded-xl bg-[#2B1E1C] px-4 font-semibold text-white">
                      Add
                    </button>
                  )}
                </form>
              </li>
            )}
            {/* Done ones keep their place until the end of the day: a mistake can be undone. */}
            {orderTodos([...data.todos, ...data.doneToday], isMineTask).map((t) => (
              <li key={t.id} id={`todo-${t.id}`} className="flex min-h-[60px] items-center gap-4 border-t border-[#EFE2D8] py-2">
                <button
                  type="button"
                  disabled={!canAct}
                  onClick={() => (t.done ? hub.undone(t, meAsPerson) : meAsPerson ? markMine(t) : setSheet({ kind: "done", task: t }))}
                  aria-label={t.done ? `Mark “${t.title}” as not done` : `Mark “${t.title}” as done`}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-[2.5px] text-xl font-bold leading-none ${t.done ? "border-[#1E6B45] bg-[#1E6B45] text-white" : "border-[#8A857D]"} disabled:opacity-40`}
                >
                  {t.done && <span aria-hidden="true">✓</span>}
                </button>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setSheet({ kind: "todo", id: t.id })} className="block w-full text-left">
                    <span className={`block break-words text-lg hover:underline ${t.done ? "text-[#60514F] line-through" : ""}`}>{t.title}</span>
                    {!!t.comments?.length && <span className="block text-sm font-semibold text-[#B83300]">More info · {plural(t.comments.length, "comment")}</span>}
                  </button>
                  {t.done ? (
                    <span className="block text-sm text-[#1E5E3E]">Done{t.doneBy.length ? ` by ${andList(t.doneBy)}` : ""}</span>
                  ) : (
                    t.assignee && (
                      <span className="block text-sm text-[#60514F]">
                        {isMineTask(t) ? "You're on it" : `${t.assignee} is on it`}
                        {mode === "tablet" && canAct && (
                          <>
                            {" · "}
                            <button type="button" onClick={() => hub.unclaim(t)} aria-label={`Undo: ${t.assignee} isn't on “${t.title}”`} className="py-1 font-semibold underline">
                              Undo
                            </button>
                          </>
                        )}
                      </span>
                    )
                  )}
                </div>
                {canAct && (
                  <button
                    type="button"
                    onClick={() => (t.done ? hub.undone(t, meAsPerson) : isMineTask(t) ? hub.unclaim(t, meAsPerson) : meAsPerson ? hub.claim(t, meAsPerson) : setSheet({ kind: "claim", task: t }))}
                    className="h-10 shrink-0 rounded-xl border-2 border-[#EFE2D8] px-3 text-sm font-semibold"
                  >
                    {t.done || isMineTask(t) ? "Undo" : t.assignee ? "Take over" : "I'll do it"}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {data.doneToday.length > 0 && (
            <p className="border-t border-[#EFE2D8] pt-3 text-[#1E5E3E]">
              <strong>{plural(data.doneToday.length, "thing")} done today</strong>
            </p>
          )}
          {mode === "me" && (
            <a href={data.tasklistUrl} target="_blank" rel="noreferrer" className="mt-2 self-start text-sm text-[#60514F] underline">
              Open the list on tasklist.sh
            </a>
          )}
        </Card>
    </>
  )

  const sheets = sheet && (
    <Sheets
      key={sheet.kind === "profile" ? `p${sheet.visitor.key}` : sheet.kind === "event" ? `e${sheet.event.id}` : sheet.kind === "todo" ? `t${sheet.id}` : sheet.kind}
      sheet={sheet}
      data={data}
      mode={mode}
      me={meAsPerson}
      close={() => setSheet(null)}
      open={setSheet}
      act={act}
      hub={hub}
      isMineTask={isMineTask}
      markMine={markMine}
      say={say}
      refresh={refresh}
      onAdded={() => setNewTodo("")}
    />
  )
  const pressStyle = <style>{`.press{touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform 80ms ease,filter 80ms ease}.press:active:not(:disabled){transform:scale(.96);filter:brightness(.9)}`}</style>

  // On the member dashboard: today's shifts and the todos, the same cards and actions as /today.
  if (embedded) {
    return (
      <Embedded.Provider value>
      <div className="flex flex-col gap-4 text-[#2B1E1C]">
        {todayCard}
        {todosCard}
        <input ref={primer} aria-hidden="true" tabIndex={-1} className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />
        {pressStyle}
        {toast && <ToastBar toast={toast} className="bottom-6" onAction={() => toast.action?.onClick()} />}
        {(local.outbox.some((i) => i.attempts > 0) || !local.online) && <SyncPill count={local.outbox.length} online={local.online} />}
        {sheets}
      </div>
      </Embedded.Provider>
    )
  }

  return (
    <div className={`min-h-screen bg-[#FAF4EF] text-[#2B1E1C] ${mode === "tablet" ? "pb-44" : "pb-40"}`}>
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pt-6 sm:px-8 sm:pt-8">
        <header className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#B83300]">Today at the Commons Hub</p>
            <h1 className="font-display text-3xl font-bold leading-tight sm:text-5xl">{new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TZ })}</h1>
          </div>
          <span className="font-display text-3xl font-medium text-[#60514F] sm:text-5xl">{hm(now)}</span>
        </header>

        {/* In the space */}
        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <H2>
              In the space <span className="font-medium text-[#60514F]">· {data.peopleCount}</span>
            </H2>
          </div>
          {!data.trusted ? (
            <p className="text-[#60514F]">
              {data.peopleCount ? `${plural(data.peopleCount, "person", "people")} came in today.` : "Nobody has come in yet today."}
              <span className="block text-sm">Names and photos show on the hub&apos;s tablet, and to members who are signed in.</span>
              {mode === "tablet" && (
                <button type="button" onClick={() => setSheet({ kind: "pair" })} className="press mt-3 flex h-12 items-center rounded-full border-2 border-[#2B1E1C] px-5 font-semibold text-[#2B1E1C]">
                  Pair this tablet
                </button>
              )}
            </p>
          ) : (
            peopleList
          )}
          {!data.trusted && checkInTile}
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Happening today */}
          <Card className="flex flex-col gap-3">
            <H2>Happening today</H2>
            {data.events.length === 0 ? (
              <p className="text-[#60514F]">Nothing booked today.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.events.map((e) => (
                  <li key={e.id} className={e.cancelled || e.endMs <= data.now ? "opacity-50" : ""}>
                    <button type="button" onClick={() => setSheet({ kind: "event", event: e })} className="press -mx-2 flex w-[calc(100%+1rem)] gap-3 rounded-xl px-2 py-1 text-left">
                      <span className="w-14 shrink-0 font-display text-lg font-semibold text-[#B83300]">{hm(e.startMs)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{e.title}</span>
                        <span className="block text-sm text-[#60514F]">
                          {[e.rooms.join(", "), `until ${hm(e.endMs)}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span aria-hidden="true" className="self-center text-xl text-[#60514F]">
                        ›
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setSheet({ kind: "events" })} className="mt-auto self-start font-semibold text-[#B83300]">
              Upcoming events →
            </button>
          </Card>

          {shiftsCard}
        </div>

        {todosCard}

        {mode === "tablet" && <OnYourPhone />}
      </div>

      {/* The three big actions */}
      <nav aria-label="Actions" className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EFE2D8] bg-[#FAF4EF]/95 backdrop-blur">
        <div className="mx-auto grid max-w-4xl grid-cols-3 gap-2 px-4 py-3 sm:gap-3 sm:px-8 sm:py-4">
          {/* On the tablet the calendar opens over this page: a page of its own would leave no way back. */}
          {mode === "tablet" ? (
            <button type="button" onClick={() => setSheet({ kind: "shifts" })} className="press flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#FF4C02] p-2 text-center text-base font-bold leading-tight text-white sm:min-h-[120px] sm:text-xl">
            <CalendarIcon />
            <span>
              Sign up
              <br />
              for a shift
            </span>
          </button>
          ) : (
            <Link href="/shifts" className="press flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#FF4C02] p-2 text-center text-base font-bold leading-tight text-white sm:min-h-[120px] sm:text-xl">
            <CalendarIcon />
            <span>
              Sign up
              <br />
              for a shift
            </span>
          </Link>
          )}
          <button type="button" disabled={!canAct} onClick={() => (primer.current?.focus(), setSheet({ kind: "contribution" }))} className="press flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#FFB900] p-2 text-center text-base font-bold leading-tight text-[#2B1E1C] disabled:opacity-50 sm:min-h-[120px] sm:text-xl">
            <StarIcon />
            <span>
              Record a<br />
              contribution
            </span>
          </button>
          <button type="button" disabled={!canAct} onClick={() => setSheet({ kind: "thanks" })} className="press flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#104E64] p-2 text-center text-base font-bold leading-tight text-white disabled:opacity-50 sm:min-h-[120px] sm:text-xl">
            <HeartIcon />
            <span>
              Thank
              <br />
              someone
            </span>
          </button>
        </div>
      </nav>

      <input ref={primer} aria-hidden="true" tabIndex={-1} className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0" />
      {pressStyle}

      {toast && <ToastBar toast={toast} className="bottom-36 sm:bottom-40" onAction={() => toast.action?.onClick()} />}
      {(local.outbox.some((i) => i.attempts > 0) || !local.online) && <SyncPill count={local.outbox.length} online={local.online} />}

      {welcome.arrivals.length > 0 && !sheet && (
        <Welcome
          data={data}
          mode={mode}
          arrivals={welcome.arrivals}
          now={now}
          closesAt={welcome.closesAt}
          onClose={welcome.dismiss}
          onProfile={(v) => setSheet({ kind: "profile", visitor: v })}
          onClaim={(task, person) => hub.claim(task, person)}
        />
      )}

      {sheets}
    </div>
  )
}

/** The tablet's page, to take along: a QR code to /today. */
function OnYourPhone() {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => setUrl(`${window.location.origin}/today`), [])
  const qr = useQr(url)
  if (!url || !qr) return null
  return (
    <Card className="flex items-center gap-5">
      <div className="h-28 w-28 shrink-0 rounded-xl bg-white p-2 [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
      <div className="min-w-0">
        <H2>Open this page on your phone</H2>
        <p className="text-[#60514F]">Scan to see who is in, what is on today and what needs doing.</p>
        <p className="break-all text-sm text-[#60514F]">{url.replace(/^https?:\/\//, "")}</p>
      </div>
    </Card>
  )
}

function ShiftsToday({ data, onEvent, onPerson }: { data: HubToday; onEvent: (e: HubEvent) => void; onPerson: (p: HubShift["people"][number]) => void }) {
  /** The event a gap is for: tapping the gap opens its details, as under "Happening today". */
  const eventOf = (g: { startMs: number; endMs: number }) => data.events.find((e) => e.needsSteward && e.startMs < g.endMs && e.endMs > g.startMs) ?? data.events.find((e) => !e.cancelled && e.startMs < g.endMs && e.endMs > g.startMs)
  const rows = [
    ...data.shifts.map((s) => ({ kind: "shift" as const, startMs: s.startMs, s })),
    ...data.gaps.map((g) => ({ kind: "gap" as const, startMs: g.startMs, g })),
  ].sort((a, b) => a.startMs - b.startMs)
  if (rows.length === 0) return <p className="text-[#60514F]">Nobody on shift today, and nothing needs one.</p>
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) =>
        r.kind === "shift" ? (
          <li key={`s${r.startMs}-${r.s.endMs}`} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${r.s.endMs <= data.now ? "bg-[#F1EEE9]" : "bg-[#E6F3EC]"}`}>
            <span className="flex -space-x-2">
              {r.s.people.map((p) => (
                <button key={p.name} type="button" onClick={() => onPerson(p)} aria-label={`Get to know ${p.name}`} className="press rounded-full">
                  <Avatar name={p.name} src={p.avatar} size={36} />
                </button>
              ))}
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">{andList(r.s.people.map((p) => p.name))}</span>
              <span className="block text-sm text-[#1E5E3E]">
                {hm(r.s.startMs)} – {hm(r.s.endMs)}
                {r.s.startMs <= data.now && r.s.endMs > data.now ? " · on shift now" : r.s.endMs <= data.now ? " · done, thank you!" : ""}
              </span>
            </span>
          </li>
        ) : (
          <li key={`g${r.startMs}`}>
            {(() => {
              const e = eventOf(r.g)
              const row = (
                <>
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white font-bold text-[#B83300]">
                    !
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">Nobody yet</span>
                    <span className="block text-sm text-[#8F2800]">
                      {hm(r.g.startMs)} – {hm(r.g.endMs)} · {r.g.why}
                    </span>
                  </span>
                </>
              )
              const box = "flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-[#E0662E] bg-[#FFF0E8] px-3 py-2 text-left"
              return e ? (
                <button type="button" onClick={() => onEvent(e)} className={`press ${box}`}>
                  {row}
                </button>
              ) : (
                <div className={box}>{row}</div>
              )
            })()}
          </li>
        ),
      )}
    </ul>
  )
}

// ── welcome home ────────────────────────────────────────────────────────────

const WELCOMED = "chb-hub-welcomed"
function readWelcomed(day: string): string[] {
  try {
    const x = JSON.parse(localStorage.getItem(WELCOMED) || "{}") as { day?: string; keys?: string[] }
    return x.day === day ? (x.keys ?? []) : []
  } catch {
    return []
  }
}
function writeWelcomed(day: string, keys: string[]) {
  try {
    localStorage.setItem(WELCOMED, JSON.stringify({ day, keys }))
  } catch {}
}

/**
 * Who to welcome home now: people who came in during the last few minutes and
 * were not welcomed yet, the latest arrival and anyone who came in with them
 * (within two minutes). On /today, only the member themselves.
 */
function useWelcome(data: HubToday, mode: Mode, now: number) {
  const [welcomed, setWelcomed] = useState<string[]>([])
  useEffect(() => setWelcomed(readWelcomed(data.day)), [data.day])
  const windowMs = data.welcomeMinutes * 60_000
  const arrivals = useMemo(() => {
    if (!data.trusted) return []
    const recent = data.visitors.filter((v) => now - v.arrivedAt < windowMs && v.arrivedAt <= now + 60_000 && !welcomed.includes(v.key))
    const mine = mode === "me" && data.me ? recent.filter((v) => samePerson(toPerson(v), data.me!)) : recent
    if (mine.length === 0) return []
    const latest = Math.max(...mine.map((v) => v.arrivedAt))
    return mine.filter((v) => latest - v.arrivedAt < 2 * 60_000)
  }, [data, mode, now, welcomed, windowMs])
  const closesAt = arrivals.length ? Math.min(...arrivals.map((v) => v.arrivedAt)) + windowMs : 0
  const dismiss = useCallback(() => {
    const keys = [...welcomed, ...arrivals.map((v) => v.key)]
    setWelcomed(keys)
    writeWelcomed(data.day, keys)
  }, [arrivals, welcomed, data.day])
  // Gone by itself after five minutes.
  useEffect(() => {
    if (arrivals.length && now >= closesAt) dismiss()
  }, [arrivals.length, closesAt, now, dismiss])
  return { arrivals, closesAt, dismiss }
}

function Welcome({ data, mode, arrivals, now, closesAt, onClose, onProfile, onClaim }: { data: HubToday; mode: Mode; arrivals: HubVisitor[]; now: number; closesAt: number; onClose: () => void; onProfile: (v: HubVisitor) => void; onClaim: (t: HubTask, p: HubPerson) => void }) {
  const keys = new Set(arrivals.map((v) => v.key))
  const others = data.visitors.filter((v) => !keys.has(v.key))
  const first = others.length === 0
  const names = andList(arrivals.map((v) => v.name.split(" ")[0]))
  const upcoming = data.events.filter((e) => !e.cancelled && e.endMs > now).slice(0, 3)
  const open = data.todos.filter((t) => !t.assignee).slice(0, 3)
  const [left, setLeft] = useState(Math.max(0, closesAt - Date.now()))
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, closesAt - Date.now())), 1000)
    return () => clearInterval(id)
  }, [closesAt])
  const mmss = `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`
  useScrollLock()
  // Members without a word in #introductions (guests have no Discord to write it in).
  const noIntro = arrivals.filter((v) => v.discordId && !v.guest && !v.intro)
  const [origin, setOrigin] = useState<string | null>(null)
  useEffect(() => setOrigin(window.location.origin), [])
  const qr = useQr(mode === "tablet" ? (noIntro.length ? data.introductionsUrl : origin && `${origin}/today`) : null)
  const how = arrivals.length > 1 ? `You both came in at ${hm(arrivals[0].arrivedAt)}` : `Checked in at ${hm(arrivals[0].arrivedAt)}`
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3D302E]/90 p-3 sm:p-8">
      <section role="dialog" aria-modal="true" aria-label={`Welcome home, ${names}`} className="flex max-h-[96dvh] w-full max-w-3xl flex-col gap-5 overflow-y-auto overscroll-contain rounded-3xl bg-[#FAF4EF] p-6 sm:p-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex">
            {arrivals.map((v, i) => (
              <button key={v.key} type="button" onClick={() => onProfile(v)} aria-label={`Get to know ${v.name}`} className={`press rounded-full border-[6px] border-[#FAF4EF] ${i ? "-ml-7" : ""}`}>
                <Avatar name={v.name} src={v.avatar} size={120} />
              </button>
            ))}
          </div>
          <h2 className="font-display text-4xl font-bold leading-tight sm:text-5xl">Welcome home, {names}!</h2>
          <p className="text-lg text-[#60514F]">{first ? `${how} · you are the first one in today` : `${how} · ${plural(others.length, "person is", "people are")} already here`}</p>
        </div>

        {first ? (
          <Card className="text-lg">
            <strong>You are the first one in today.</strong>
            <span className="block text-base text-[#60514F]">The next ones in will see you here, ready to say hi.</span>
          </Card>
        ) : (
          <Card className="flex flex-col gap-4">
            <div>
              <H2>Already in the space</H2>
              <p className="text-[#60514F]">Tap someone to get to know them, then go say hi.</p>
            </div>
            <ul className="flex flex-wrap gap-4">
              {others.map((v) => (
                <li key={v.key}>
                  <button type="button" onClick={() => onProfile(v)} aria-label={`Get to know ${v.name}`} className="flex w-[88px] flex-col items-center gap-1.5">
                    <Avatar name={v.name} src={v.avatar} size={76} />
                    <span className="w-full truncate text-center font-semibold">{v.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex flex-col gap-2">
            <H2>Today</H2>
            {upcoming.length === 0 ? (
              <p className="text-[#60514F]">No events today.</p>
            ) : (
              upcoming.map((e) => (
                <p key={e.id} className="flex gap-3">
                  <span className="w-14 shrink-0 font-semibold text-[#B83300]">{hm(e.startMs)}</span>
                  <span>{[e.title, e.rooms.join(", ")].filter(Boolean).join(" · ")}</span>
                </p>
              ))
            )}
          </Card>
          <Card className="flex flex-col gap-2">
            <H2>Up for a task?</H2>
            {open.length === 0 ? (
              <p className="text-[#60514F]">Nothing waiting. Enjoy your day!</p>
            ) : (
              open.map((t) => (
                <div key={t.id} className="flex min-h-[52px] items-center gap-3">
                  <span className="min-w-0 flex-1">{t.title}</span>
                  <button type="button" onClick={() => onClaim(t, toPerson(mode === "me" && data.me ? data.me : arrivals[0]))} className="h-11 shrink-0 rounded-xl border-2 border-[#2B1E1C] bg-white px-3 font-semibold">
                    I&apos;ll do it
                  </button>
                </div>
              ))
            )}
          </Card>
        </div>

        {noIntro.length > 0 ? (
          <Card className="flex items-center gap-5">
            {qr && <div className="h-28 w-28 shrink-0 rounded-xl bg-white p-2 [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />}
            <div className="min-w-0">
              <H2>{arrivals.length > 1 ? `${andList(noIntro.map((v) => v.name.split(" ")[0]))}, you haven't introduced yourself yet` : "You haven't introduced yourself yet"}</H2>
              <p className="text-[#60514F]">Share about yourself in the #introductions channel on Discord, so people here know who you are.</p>
              {mode === "me" ? (
                <a href={data.introductionsUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#B83300]">
                  Open #introductions →
                </a>
              ) : (
                <p className="text-sm text-[#60514F]">Scan to open #introductions.</p>
              )}
            </div>
          </Card>
        ) : (
          mode === "tablet" &&
          qr && (
            <Card className="flex items-center gap-5">
              <div className="h-28 w-28 shrink-0 rounded-xl bg-white p-2 [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="min-w-0">
                <H2>Continue on your phone</H2>
                <p className="text-[#60514F]">Scan to see who is in, what is on today and what needs doing.</p>
              </div>
            </Card>
          )
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="text-[#60514F]">This closes by itself in {mmss}</span>
          <button type="button" onClick={onClose} className="h-16 rounded-2xl bg-[#FF4C02] px-9 text-xl font-bold text-white">
            Thanks!
          </button>
        </div>
      </section>
    </div>
  )
}

// ── the sheets ──────────────────────────────────────────────────────────────

function Sheets({
  sheet,
  data,
  mode,
  me,
  close,
  open,
  act,
  hub,
  isMineTask,
  markMine,
  say,
  refresh,
  onAdded,
}: {
  onAdded: () => void
  hub: HubActions
  isMineTask: (t: HubTask) => boolean
  markMine: (t: HubTask) => void
  sheet: Sheet
  data: HubToday
  mode: Mode
  me?: HubPerson
  close: () => void
  open: (s: Sheet) => void
  act: (body: unknown, done: string) => Promise<string | null>
  say: Say
  refresh: () => Promise<void>
}) {
  // A contribution or a thank-you closed by a tap beside it a moment ago: back as it was.
  const [draft] = useState(() => (sheet.kind === "contribution" ? keptDraft<ContributionDraft>("contribution") : null))
  const [thanksDraft] = useState(() => (sheet.kind === "thanks" ? keptDraft<ThanksDraft>("thanks") : null))
  const [restored, setRestored] = useState(!!draft)
  useEffect(() => {
    if (sheet.kind === "contribution" || sheet.kind === "thanks") dropDraft(sheet.kind)
  }, [sheet.kind])
  const [people, setPeople] = useState<HubPerson[]>(draft?.people ?? [])
  const [by, setBy] = useState<HubPerson[]>(thanksDraft?.from ?? [])
  const [title, setTitle] = useState(draft?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(draft?.minutes ?? null)
  const [step, setStep] = useState<1 | 2>(draft?.step ?? 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (body: unknown, done: string) => {
    setBusy(true)
    setError(null)
    const e = await act(body, done)
    setBusy(false)
    if (e) setError(e)
    return e
  }
  const err = error && <p className="font-semibold text-[#B83300]">{error}</p>
  const v = data.visitors

  switch (sheet.kind) {
    case "todo": {
      const task = data.todos.find((t) => t.id === sheet.id) ?? data.doneToday.find((t) => t.id === sheet.id)
      if (!task) return null
      return <TodoSheet task={task} data={data} mode={mode} me={me} close={close} open={open} hub={hub} markMine={markMine} mine={isMineTask(task)} />
    }
    case "profile":
      return (
        <Profile
          visitor={sheet.visitor}
          mode={mode}
          isMe={!!me && samePerson(toPerson(sheet.visitor), me)}
          onClose={close}
          busy={busy}
          error={err}
          // Still in the space (not a profile kept open after they left), and theirs to do: anyone on the hub's tablet, only yourself on /today.
          onCheckOut={
            data.visitors.some((x) => x.key === sheet.visitor.key) && (mode === "tablet" ? data.trusted : !!me && samePerson(toPerson(sheet.visitor), me))
              ? () => hub.checkOut(toPerson(sheet.visitor), `See you soon, ${sheet.visitor.name.split(" ")[0]}!`)
              : undefined
          }
        />
      )

    case "done": {
      // As it is now (marked done by you a moment ago, from the toast).
      const live = data.todos.find((t) => t.id === sheet.task.id) ?? data.doneToday.find((t) => t.id === sheet.task.id) ?? sheet.task
      // On /today you did it (marked already, or marked now): who did it with you. On the tablet: who did it.
      const withMe = mode === "me" && !!me
      const others = withMe ? people.filter((p) => !samePerson(p, me!)) : people
      const names = others.map((p) => p.name)
      const label = withMe ? (names.length ? `Done with ${andList(names)}` : sheet.with ? "Pick who" : "Just me") : names.length ? `Done by ${andList(names)}` : "Pick who did it"
      return (
        <Modal eyebrow={sheet.with ? "Done ✓" : "Mark as done"} title={sheet.task.title} onClose={close}>
          <h3 className="text-lg font-semibold">{withMe ? "Who did it with you?" : "Who did it?"}</h3>
          <PeoplePicker visitors={withMe ? v.filter((x) => !samePerson(toPerson(x), me!)) : v} value={others} onChange={setPeople} multi label={withMe ? "Tap one or more, or type a name." : "People in the space today. Tap one or more."} />
          <Big
            tone="green"
            disabled={withMe ? !!sheet.with && others.length === 0 : others.length === 0}
            onClick={() =>
              withMe
                ? hub.done(live, [me!, ...others], names.length ? `Thank you, you and ${andList(names)}!` : `Done, thank you! “${sheet.task.title}”`)
                : hub.done(live, others, `Thank you, ${andList(names)}!`)
            }
          >
            {label}
          </Big>
        </Modal>
      )
    }

    case "claim":
      return (
        <Modal eyebrow={sheet.task.assignee ? `Take over from ${sheet.task.assignee}` : "I'll do it"} title={sheet.task.title} onClose={close}>
          <h3 className="text-lg font-semibold">Who are you?</h3>
          <PeoplePicker visitors={v} value={people} onChange={setPeople} label="People in the space today." />
          {err}
          <Big disabled={people.length === 0} onClick={() => hub.claim(sheet.task, people[0], `It's yours, ${people[0]?.name}. Thank you!`)}>
            {people.length ? `${people[0].name} takes it` : "Pick your name"}
          </Big>
        </Modal>
      )

    case "add":
      return (
        <Modal eyebrow="Add a todo" title={sheet.title} onClose={close}>
          {mode === "tablet" && (
            <>
              <h3 className="text-lg font-semibold">
                Who&apos;s adding it? <span className="font-normal text-[#60514F]">(Optional)</span>
              </h3>
              <PeoplePicker visitors={v} value={by} onChange={setBy} label="In the space today" />
            </>
          )}
          {mode === "me" ? (
            <div className="grid grid-cols-2 gap-2">
              <Chip selected={people.length > 0} onClick={() => setPeople([me!])}>
                I&apos;ll do it
              </Chip>
              <Chip selected={people.length === 0} onClick={() => setPeople([])}>
                Leave it open
              </Chip>
            </div>
          ) : (
            <>
              <h3 className="text-lg font-semibold">
                Who&apos;ll do it? <span className="font-normal text-[#60514F]">(Optional)</span>
              </h3>
              {by[0] && !people.some((p) => samePerson(p, by[0])) && (
                <Chip selected={false} onClick={() => setPeople([by[0]])}>
                  {by[0].name}: I&apos;ll do it
                </Chip>
              )}
              <PeoplePicker visitors={v} value={people} onChange={setPeople} label="In the space today" />
            </>
          )}
          {err}
          <Big
            onClick={() => {
              onAdded()
              hub.add(sheet.title, me ?? by[0], people[0])
            }}
          >
            {people[0] ? `Add it, ${people[0].name} will do it` : "Add to the list"}
          </Big>
        </Modal>
      )

    case "contribution": {
      const open = data.todos.slice(0, 6)
      const [picked] = [open.find((t) => t.title === title)]
      return (
        <Modal eyebrow={mode === "tablet" ? `Step ${step} of 2` : "Thank you!"} title={step === 2 ? "Who did it?" : "Record a contribution"}
          onClose={close}
          onDismiss={() => {
            if (title.trim() || minutes || people.length) keepDraft("contribution", { title, minutes, people, step } satisfies ContributionDraft)
            close()
          }}
        >
          {restored && <Restored onStartOver={() => (setTitle(""), setMinutes(null), setPeople([]), setStep(1), setRestored(false))} />}
          {step === 1 ? (
            <>
              <label className="flex flex-col gap-2">
                <span className="text-lg font-semibold">What was done?</span>
                <textarea autoFocus value={title} onChange={(e) => setTitle(e.target.value)} rows={2} maxLength={280} placeholder="e.g. Cleaned the kitchen after the potluck" className="resize-none rounded-xl border-2 border-[#EFE2D8] px-4 py-3 text-lg focus:border-[#2B1E1C]" />
              </label>
              {open.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-[#60514F]">Or pick an open todo</span>
                  <div className="flex flex-wrap gap-2">
                    {open.map((t) => (
                      <Chip key={t.id} selected={picked?.id === t.id} onClick={() => setTitle(picked?.id === t.id ? "" : t.title)}>
                        {t.title}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <h3 className="text-lg font-semibold">
                  How long did it take? <span className="font-normal text-[#60514F]">(optional)</span>
                </h3>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 30, 60, 120].map((m) => (
                    <Chip key={m} selected={minutes === m} onClick={() => setMinutes(minutes === m ? null : m)}>
                      <span className="whitespace-nowrap text-sm sm:text-base">{m < 60 ? `${m} min` : `${m / 60} h`}</span>
                    </Chip>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <p className="-mt-2 rounded-xl bg-[#FAF4EF] px-4 py-3 text-lg">
                {title.trim()}
                {minutes ? <span className="text-[#60514F]"> · {minutes < 60 ? `${minutes} min` : `${minutes / 60} h`}</span> : null}
              </p>
              <PeoplePicker visitors={v} value={people} onChange={setPeople} multi label="People in the space today. Tap one or more." />
            </>
          )}
          {err}
          {mode === "tablet" && step === 1 ? (
            <Big disabled={title.trim().length < 3} onClick={() => setStep(2)}>
              Next: who did it?
            </Big>
          ) : (
            <Big
              disabled={title.trim().length < 3 || (mode === "tablet" && people.length === 0)}
              onClick={() => {
                hub.contribution(title, picked, me ? [me] : people, minutes)
              }}
            >
              {mode === "tablet" && people.length === 0 ? "Pick who did it" : "Record it"}
            </Big>
          )}
          {step === 2 && (
            <button type="button" onClick={() => setStep(1)} className="press self-center rounded-lg px-2 py-1 font-semibold text-[#B83300]">
              ← Back
            </button>
          )}
        </Modal>
      )
    }

    case "thanks": {
      const [from, setFrom] = [people.slice(-1), (p: HubPerson[]) => setPeople(p)]
      return <Thanks data={data} mode={mode} me={me} onClose={close} run={run} busy={busy} error={err} from={from} setFrom={setFrom} draft={thanksDraft} />
    }

    case "checkin":
      if (sheet.other)
        return (
          <Modal eyebrow="Welcome in" title="Who came in?" onClose={close}>
            <p className="text-[#60514F]">Someone who came in with you, or whom the door didn&apos;t see.</p>
            <PeoplePicker visitors={[]} value={people} onChange={setPeople} />
            {err}
            <Big tone="orange" disabled={people.length === 0} onClick={() => hub.checkIn(people[0], `${people[0]?.name} is checked in. Welcome!`)}>
              {people.length ? `Check in ${people[0].name}` : "Find their name"}
            </Big>
            <p className="text-center text-sm text-[#60514F]">They&apos;ll appear under “In the space” until midnight.</p>
          </Modal>
        )
      return (
        <Modal eyebrow="Welcome in" title="Who are you?" onClose={close}>
          <p className="text-[#60514F]">For when you came in with someone else and the door didn&apos;t see you.</p>
          <PeoplePicker visitors={[]} value={people} onChange={setPeople} />
          {err}
          <Big tone="orange" disabled={people.length === 0} onClick={() => hub.checkIn(people[0], `Welcome, ${people[0]?.name}!`)}>
            {people.length ? `I'm ${people[0].name}` : "Find your name"}
          </Big>
          <p className="text-center text-sm text-[#60514F]">You&apos;ll appear under “In the space” until midnight.</p>
        </Modal>
      )

    case "events":
      return <Upcoming data={data} mode={mode} onClose={close} onSteward={(event) => open({ kind: "steward", event })} onEvent={(event) => open({ kind: "event", event, from: "events" })} />

    case "event":
      return (
        <EventDetails
          event={sheet.event}
          data={data}
          canSteward={mode === "me" ? !!data.me : data.trusted}
          onClose={sheet.from === "events" ? () => open({ kind: "events" }) : close}
          back={sheet.from === "events"}
          onSteward={() => open({ kind: "steward", event: sheet.event })}
        />
      )

    case "steward":
      return <Steward event={sheet.event} data={data} mode={mode} me={me} onClose={close} say={say} refresh={refresh} />

    case "pair":
      return <Pair onClose={close} />

    case "shifts":
      return <ShiftsCalendar onClose={close} refresh={refresh} />
  }
}

function Thanks({ data, mode, me, onClose, run, busy, error, from, setFrom, draft }: { data: HubToday; mode: Mode; me?: HubPerson; onClose: () => void; run: (b: unknown, d: string) => Promise<string | null>; busy: boolean; error: React.ReactNode; from: HubPerson[]; setFrom: (p: HubPerson[]) => void; draft?: ThanksDraft | null }) {
  const [to, setTo] = useState<HubPerson[]>(draft?.to ?? [])
  const [message, setMessage] = useState(draft?.message ?? "")
  const [step, setStep] = useState<1 | 2>(draft?.step ?? 1)
  const [restored, setRestored] = useState(!!draft)
  const others = me ? data.visitors.filter((v) => !samePerson(toPerson(v), me)) : data.visitors
  const names = andList(to.map((p) => p.name))
  const send = () => run({ type: "thanks", to, message, ...(from[0] ? { from: from[0] } : {}) }, `Thanks sent to ${names}, in #praise on Discord.`)
  return (
    <Modal eyebrow={mode === "tablet" ? `Step ${step} of 2` : undefined} title={step === 2 ? "Who is it from?" : "Thank someone"}
      onClose={onClose}
      onDismiss={() => {
        if (to.length || message.trim() || from.length) keepDraft("thanks", { to, message, from, step } satisfies ThanksDraft)
        onClose()
      }}
    >
      {restored && <Restored onStartOver={() => (setTo([]), setMessage(""), setFrom([]), setStep(1), setRestored(false))} />}
      {step === 1 ? (
        <>
          <h3 className="text-lg font-semibold">Who do you want to thank?</h3>
          <PeoplePicker visitors={others} value={to} onChange={setTo} multi label="People in the space today. Tap one or more." />
          <label className="flex flex-col gap-2">
            <span className="text-lg font-semibold">For what?</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} maxLength={500} placeholder="e.g. for the amazing soup at the potluck" className="resize-none rounded-xl border-2 border-[#EFE2D8] px-4 py-3 text-lg focus:border-[#2B1E1C]" />
          </label>
        </>
      ) : (
        <>
          <p className="-mt-2 rounded-xl bg-[#FAF4EF] px-4 py-3 text-lg">
            Thanks to <strong>{names}</strong>
            {message.trim() ? ` ${message.trim()}` : ""}
          </p>
          <PeoplePicker visitors={data.visitors.filter((v) => !to.some((t) => samePerson(t, toPerson(v))))} value={from} onChange={setFrom} label="In the space today. Optional: skip it to send the thanks without a name." />
        </>
      )}
      {error}
      {mode === "tablet" && step === 1 ? (
        <Big tone="teal" disabled={to.length === 0} onClick={() => setStep(2)}>
          {to.length ? "Next: who is it from?" : "Pick who to thank"}
        </Big>
      ) : (
        <Big tone="teal" disabled={busy || to.length === 0} onClick={send}>
          {to.length ? `Send thanks to ${names}` : "Pick who to thank"}
        </Big>
      )}
      {step === 2 && (
        <button type="button" onClick={() => setStep(1)} className="press self-center rounded-lg px-2 py-1 font-semibold text-[#B83300]">
          ← Back
        </button>
      )}
      <p className="text-center text-sm text-[#60514F]">Posted in #praise on the community&apos;s Discord.</p>
    </Modal>
  )
}

function Profile({ visitor: v, mode, isMe, onClose, onCheckOut, busy, error }: { visitor: HubVisitor; mode: Mode; isMe: boolean; onClose: () => void; onCheckOut?: () => void; busy?: boolean; error?: React.ReactNode }) {
  useScrollLock()
  const [more, setMore] = useState(false)
  const long = (v.intro?.length ?? 0) > 280
  const here = v.arrivedAt > 0
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center overscroll-contain bg-[#2B1E1C]/70 p-4 sm:p-10" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={v.name} onClick={(e) => e.stopPropagation()} className="relative flex max-h-[90dvh] w-full max-w-xl flex-col items-center gap-4 overflow-y-auto overscroll-contain rounded-3xl bg-white p-8 text-center sm:p-10">
        <button type="button" onClick={onClose} aria-label="Close" className="press absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FAF4EF] text-2xl">
          ×
        </button>
        <Avatar name={v.name} src={v.avatar?.replace(/size=\d+/, "size=512")} size={180} />
        <h2 className="font-display text-4xl font-bold">{v.name}</h2>
        <p className="text-[#60514F]">
          {here ? `Here since ${hm(v.arrivedAt)}` : "Not in the space right now"}
          {v.guest ? " · guest" : ""}
        </p>
        {v.intro ? (
          <div className="flex w-full flex-col items-center gap-2">
            <p className={`max-w-prose whitespace-pre-line text-lg leading-relaxed ${long && !more ? "line-clamp-5" : ""}`}>{v.intro}</p>
            {long && (
              <button type="button" onClick={() => setMore(!more)} className="press rounded-lg px-2 py-1 font-semibold text-[#B83300]">
                {more ? "View less" : "View more"}
              </button>
            )}
          </div>
        ) : (
          here && <p className="text-[#60514F]">{v.guest ? "Visiting the hub today." : "No introduction yet."}</p>
        )}
        {!isMe && here && <p className="text-lg italic text-[#8F2800]">“I&apos;m in the space today, come talk to me!”</p>}
        {error}
        {onCheckOut && (
          <div className="mt-2 flex w-full flex-col items-center gap-1.5 border-t border-[#EFE2D8] pt-5">
            <button type="button" disabled={busy} onClick={onCheckOut} className="press h-14 rounded-2xl border-2 border-[#2B1E1C] bg-white px-8 text-lg font-semibold disabled:opacity-50">
              {isMe ? "Check out" : `Check out ${v.name.split(" ")[0]}`}
            </button>
            <p className="text-sm text-[#60514F]">{isMe ? "Leaving for the day? This takes you off today's list." : `Leaving for the day? This takes ${v.name.split(" ")[0]} off today's list.`}</p>
          </div>
        )}
        {mode === "me" && v.profileUrl && (
          <Link href={v.profileUrl} className="font-semibold text-[#B83300]">
            {isMe ? "Your profile →" : `${v.name.split(" ")[0]}'s profile →`}
          </Link>
        )}
      </section>
    </div>
  )
}

/**
 * Pairing this tablet from a steward's phone (lib/tablet-pairing), as on
 * /tablet/shifts: a QR code and a 6-digit code; once approved on the phone,
 * the page reloads trusted. Nobody signs in on the tablet itself.
 */
function Pair({ onClose }: { onClose: () => void }) {
  const [pairing, setPairing] = useState<{ id: string; code: string; qrSvg: string } | null>(null)
  const [state, setState] = useState<"loading" | "waiting" | "expired" | "error">("loading")
  const start = useCallback(() => {
    setState("loading")
    fetch("/api/tablet/pair", { method: "POST" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((p: { id: string; code: string; qrSvg: string }) => (setPairing(p), setState("waiting")))
      .catch(() => setState("error"))
  }, [])
  useEffect(start, [start])
  useEffect(() => {
    if (state !== "waiting" || !pairing) return
    const id = setInterval(() => {
      fetch(`/api/tablet/pair?id=${encodeURIComponent(pairing.id)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { status: string }) => {
          if (d.status === "approved") window.location.assign("/tablet")
          else if (d.status === "expired") setState("expired")
        })
        .catch(() => {})
    }, 2_000)
    return () => clearInterval(id)
  }, [state, pairing])
  return (
    <Modal title="Pair this tablet" eyebrow="Stewards" onClose={onClose}>
      <p className="text-lg text-[#60514F]">
        Scan the code with your phone, signed in as a steward, and approve. Or open commonshub.brussels/tablet/pair and type the code. The tablet then shows who is in the space, booking names and introductions. Only pair the tablet that stays in the hub.
      </p>
      {state === "waiting" && pairing && (
        <div className="flex flex-col items-center gap-4">
          <div className="h-56 w-56 rounded-2xl bg-white p-2 ring-1 ring-[#EFE2D8] [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: pairing.qrSvg }} />
          <p className="font-mono text-5xl font-bold tabular-nums tracking-widest">
            {pairing.code.slice(0, 3)} {pairing.code.slice(3)}
          </p>
          <p className="text-[#60514F]">Waiting for a steward to approve…</p>
        </div>
      )}
      {state === "loading" && <p className="text-[#60514F]">One moment…</p>}
      {(state === "expired" || state === "error") && (
        <>
          <p className="font-semibold text-[#8F2800]">{state === "expired" ? "This code has expired." : "Could not start pairing."}</p>
          <Big tone="orange" onClick={start}>
            Show a new code
          </Big>
        </>
      )}
    </Modal>
  )
}

/** An event or a booking: when, where, what it is about, who stewards it (as tapping one on /tablet/shifts shows). */
function EventDetails({ event: e, data, canSteward, onClose, back, onSteward }: { event: HubEvent; data: HubToday; canSteward: boolean; onClose: () => void; back?: boolean; onSteward: () => void }) {
  const over = e.endMs <= Date.now()
  const qr = useQr(e.url)
  return (
    <Modal title={e.title} eyebrow={`${dayLabel(e.shift.day, data.day)} · ${hm(e.startMs)} – ${hm(e.endMs)}`} onClose={onClose}>
      {e.rooms.length > 0 && <p className="-mt-3 text-lg text-[#60514F]">{e.rooms.join(", ")}</p>}
      {e.asksSteward && e.needsSteward && <p className="-mt-2 self-start rounded-full bg-[#FFE9DF] px-3 py-1 text-sm font-semibold text-[#8F2800]">Steward needed</p>}
      {e.description ? (
        <p className="whitespace-pre-line break-words text-lg leading-relaxed text-[#2B1E1C]">{e.description}</p>
      ) : (
        !data.trusted && e.booking && <p className="text-[#60514F]">A room booking. Its details show on the hub&apos;s tablet, and to members who are signed in.</p>
      )}
      <p className={`font-semibold ${e.cancelled || e.noSteward ? "text-[#60514F]" : e.needsSteward ? "text-[#8F2800]" : "text-[#1E5E3E]"}`}>
        {e.cancelled
          ? "It was cancelled, so nobody needs to be there for it."
          : e.noSteward
            ? "A community gathering: it needs no steward."
            : e.needsSteward
              ? `${e.stewards.length ? `On shift for part of it: ${andList(e.stewards)}. It still needs a steward` : "Nobody is on shift for it yet"} · earns ${plural(e.reward, "token")} (1 per hour)`
              : over && e.stewards.length === 0
                ? "It is over."
                : `On shift: ${andList(e.stewards) || "covered"}`}
      </p>
      {e.needsSteward && canSteward && (
        <Big tone="orange" onClick={onSteward}>
          I&apos;ll steward it
        </Big>
      )}
      {e.url && qr && (
        <div className="flex items-center gap-4 rounded-2xl bg-[#FAF4EF] p-4">
          <div className="h-28 w-28 shrink-0 rounded-xl bg-white p-2 [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="min-w-0">
            <p className="font-semibold">Scan to open the event page</p>
            <p className="break-all text-sm text-[#60514F]">{e.url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</p>
          </div>
        </div>
      )}
      {back && (
        <button type="button" onClick={onClose} className="self-center font-semibold text-[#B83300]">
          ← All upcoming events
        </button>
      )}
    </Modal>
  )
}

// The next two weeks, kept from the last time they were fetched (in memory, and in the browser across
// reloads), so the list opens at once; a fresh copy replaces it as soon as it arrives.
const UPCOMING = "chb-hub-upcoming"
let upcomingKept: { trusted: boolean; up: HubUpcoming } | null = null
function keptUpcoming(trusted: boolean): HubUpcoming | null {
  if (!upcomingKept) {
    try {
      upcomingKept = JSON.parse(localStorage.getItem(UPCOMING) ?? "null")
    } catch {
      /* private mode: no copy */
    }
  }
  // What a trusted tablet shows is not for one that is no longer trusted, and the other way round is incomplete.
  return upcomingKept && upcomingKept.trusted === trusted && Array.isArray(upcomingKept.up?.days) ? upcomingKept.up : null
}
async function fetchUpcoming(trusted: boolean): Promise<HubUpcoming | null> {
  try {
    const r = await fetch("/api/hub/upcoming", { cache: "no-store" })
    if (!r.ok) return null
    const up = (await r.json()) as HubUpcoming
    if (!Array.isArray(up.days)) return null
    upcomingKept = { trusted, up }
    try {
      localStorage.setItem(UPCOMING, JSON.stringify(upcomingKept))
    } catch {
      /* private mode */
    }
    return up
  } catch {
    return null
  }
}

function Upcoming({ data, mode, onClose, onSteward, onEvent }: { data: HubToday; mode: Mode; onClose: () => void; onSteward: (e: HubEvent) => void; onEvent: (e: HubEvent) => void }) {
  const [up, setUp] = useState<HubUpcoming | null>(() => keptUpcoming(data.trusted))
  const [onlyOpen, setOnlyOpen] = useState(false)
  useEffect(() => {
    let on = true
    fetchUpcoming(data.trusted).then((fresh) => on && setUp((kept) => fresh ?? kept ?? { days: [] }))
    return () => {
      on = false
    }
  }, [data.trusted])
  const open = up?.days.flatMap((d) => d.events).filter((e) => e.needsSteward && e.endMs > Date.now()).length ?? 0
  const days = (up?.days ?? []).map((d) => ({ ...d, events: d.events.filter((e) => e.endMs > Date.now() && (!onlyOpen || e.needsSteward)) })).filter((d) => d.events.length)
  return (
    <Modal title="All upcoming events" eyebrow="The next two weeks" onClose={onClose} wide tall>
      <div role="group" aria-label="Filter" className="flex gap-1 self-start rounded-full bg-[#EFE2D8] p-1">
        <button type="button" onClick={() => setOnlyOpen(false)} className={`h-11 rounded-full px-4 font-semibold ${onlyOpen ? "" : "bg-white"}`}>
          All
        </button>
        <button type="button" onClick={() => setOnlyOpen(true)} className={`h-11 rounded-full px-4 font-semibold ${onlyOpen ? "bg-white" : ""}`}>
          Needs a steward · {open}
        </button>
      </div>
      {!up && <p className="text-[#60514F]">Loading…</p>}
      {up && days.length === 0 && <p className="text-[#60514F]">{onlyOpen ? "Every event has a steward. Thank you!" : "Nothing on in the next two weeks."}</p>}
      {days.map((d) => (
        <section key={d.day} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[#60514F]">{dayLabel(d.day, data.day)}</h3>
          {d.events.map((e) => (
            <article key={e.id} className={`flex flex-wrap items-center gap-4 rounded-2xl p-4 ${e.needsSteward ? "border-2 border-dashed border-[#E0662E] bg-white" : "border-2 border-[#FAF4EF] bg-[#FAF4EF]"} ${e.cancelled ? "opacity-50" : ""}`}>
              <button type="button" onClick={() => onEvent(e)} aria-label={`Details of ${e.title}`} className="press flex min-w-0 flex-1 basis-64 items-center gap-4 text-left">
                <span className="w-20 shrink-0">
                  <span className="block font-display text-xl font-semibold text-[#B83300]">{hm(e.startMs)}</span>
                  <span className="block text-sm text-[#60514F]">until {hm(e.endMs)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{e.title}</span>
                  {e.rooms.length > 0 && <span className="block text-sm text-[#60514F]">{e.rooms.join(", ")}</span>}
                  {e.cancelled ? (
                    <span className="block text-sm font-semibold text-[#60514F]">Cancelled</span>
                  ) : e.noSteward ? (
                    <span className="block text-sm font-semibold text-[#60514F]">Community gathering · no steward needed</span>
                  ) : e.needsSteward ? (
                    <span className="block text-sm font-semibold text-[#8F2800]">Needs a steward · earns {plural(e.reward, "token")} (1 per hour)</span>
                  ) : (
                    <span className="block text-sm font-semibold text-[#1E5E3E]">Steward: {andList(e.stewards) || "on shift"}</span>
                  )}
                </span>
                <span aria-hidden="true" className="text-xl text-[#60514F]">
                  ›
                </span>
              </button>
              {e.needsSteward && (mode === "me" ? !!data.me : data.trusted) && (
                <button type="button" onClick={() => onSteward(e)} className="h-14 shrink-0 rounded-2xl bg-[#FF4C02] px-5 text-lg font-bold text-white">
                  I&apos;ll steward it
                </button>
              )}
            </article>
          ))}
        </section>
      ))}
      <Link href="/events" className="self-center font-semibold text-[#B83300]">
        More on commonshub.brussels/events
      </Link>
    </Modal>
  )
}

/** The week's shifts calendar (what /tablet/shifts shows), over the tablet's home so that closing it is the way back. */
function ShiftsCalendar({ onClose, refresh }: { onClose: () => void; refresh: () => void }) {
  const [week, setWeek] = useState(0)
  // The copy kept from the last fetch shows at once; a fresh one replaces it as soon as it arrives.
  const [board, setBoard] = useState<TabletData | null>(() => keptWeek(0))
  const [failed, setFailed] = useState(false)
  const asked = useRef(0)
  const load = useCallback((w: number) => {
    const n = ++asked.current
    setFailed(false)
    const kept = keptWeek(w)
    if (kept) setBoard(kept)
    fetchWeek(w).then((fresh) => {
      if (n !== asked.current) return
      if (fresh) setBoard(fresh)
      else if (!kept) setFailed(true)
    })
    // The weeks beside it, so that Previous and Next are there at once too.
    for (const near of [w - 1, w + 1]) if (!keptWeek(near)) fetchWeek(near)
  }, [])
  useEffect(() => load(week), [load, week])
  return (
    <Modal wide tall eyebrow="Earn tokens" title="Sign up for a shift" onClose={onClose}>
      {board ? (
        <div className={board.week === week ? "" : "opacity-50"}>
          <TabletBoard
            days={board.days}
            week={board.week}
            trusted={board.trusted}
            shiftsAvailable={board.shiftsAvailable}
            rewardAmountPerHour={board.rewardAmountPerHour}
            // A sign-up or a change: the calendar again, and today's shifts on the page behind.
            embed={{ onWeek: setWeek, onRefresh: () => (load(week), refresh()) }}
          />
        </div>
      ) : failed ? (
        <p className="text-[#60514F]">
          The calendar didn&apos;t load.{" "}
          <button type="button" onClick={() => load(week)} className="font-semibold text-[#B83300] underline">
            Try again
          </button>
        </p>
      ) : (
        <p className="text-[#60514F]">Loading the calendar…</p>
      )}
    </Modal>
  )
}

// The weeks of the shifts calendar, kept like the upcoming events (in memory, and in the browser across
// reloads). A copy older than an hour is not shown: by then "this week" may be another one.
const WEEKS = "chb-hub-shift-weeks"
const WEEK_KEPT_MS = 3_600_000
let weeksKept: Record<string, { at: number; board: TabletData }> | null = null
function keptWeek(week: number): TabletData | null {
  if (!weeksKept) {
    try {
      weeksKept = JSON.parse(localStorage.getItem(WEEKS) ?? "null")
    } catch {
      /* private mode: no copy */
    }
  }
  const kept = weeksKept?.[week]
  return kept && Date.now() - kept.at < WEEK_KEPT_MS && Array.isArray(kept.board?.days) ? kept.board : null
}
async function fetchWeek(week: number): Promise<TabletData | null> {
  try {
    const r = await fetch(`/api/tablet/week?week=${week}`, { cache: "no-store" })
    if (!r.ok) return null
    const board = (await r.json()) as TabletData
    if (!Array.isArray(board.days) || board.week !== week) return null
    const now = Date.now()
    // Only what is still fresh is kept, and nothing from before the tablet was paired or unpaired.
    const rest = Object.entries(weeksKept ?? {}).filter(([, k]) => now - k.at < WEEK_KEPT_MS && k.board.trusted === board.trusted)
    weeksKept = { ...Object.fromEntries(rest), [week]: { at: now, board } }
    try {
      localStorage.setItem(WEEKS, JSON.stringify(weeksKept))
    } catch {
      /* private mode */
    }
    return board
  } catch {
    return null
  }
}

/** Sign up for the shift that covers an event (as /tablet/shifts does): a Discord member, from today's people first. */
function Steward({ event, data, mode, me, onClose, say, refresh }: { event: StewardTarget; data: HubToday; mode: Mode; me?: HubPerson; onClose: () => void; say: (t: string) => void; refresh: () => Promise<void> }) {
  const [people, setPeople] = useState<HubPerson[]>(me ? [me] : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const who = people[0]
  const start = `${String(Math.floor(event.shift.start / 60)).padStart(2, "0")}:${String(event.shift.start % 60).padStart(2, "0")}`
  const sign = async () => {
    if (!who?.discordId) return
    setBusy(true)
    setError(null)
    const r = await post("/api/tablet/signup", { day: event.shift.day, start: event.shift.start, hours: event.shift.hours, discordUserId: who.discordId })
    setBusy(false)
    if (!r.ok) return setError(r.error ?? "Please try again")
    onClose()
    say(`Thank you, ${who.name}! You're the steward from ${start}. Check your Discord messages.`)
    await refresh()
  }
  return (
    <Modal eyebrow={event.eyebrow ?? "Become the steward"} title={event.title} onClose={onClose}>
      <p className="text-lg text-[#60514F]">
        {dayLabel(event.shift.day, data.day)}, shift from {start} for {plural(event.shift.hours, "hour")}
        {event.rooms.length ? ` · ${event.rooms.join(", ")}` : ""} · earns {plural(event.reward, "token")}
      </p>
      {mode === "me" ? (
        !me?.discordId && <p className="font-semibold text-[#B83300]">Sign in with Discord to sign up for shifts from here, or use /shifts.</p>
      ) : (
        <>
          <h3 className="text-lg font-semibold">Who are you?</h3>
          <PeoplePicker visitors={data.visitors} value={people} onChange={setPeople} guests={false} label="People in the space today." />
        </>
      )}
      {error && <p className="font-semibold text-[#B83300]">{error}</p>}
      <Big tone="orange" disabled={busy || !who?.discordId} onClick={sign}>
        {who ? (mode === "me" ? "Sign me up" : `${who.name}, sign me up`) : "Pick your name"}
      </Big>
      <p className="text-center text-sm text-[#60514F]">You&apos;ll get a Discord message with the details and a link to cancel.</p>
    </Modal>
  )
}

// ── icons ──

const icon = (d: React.ReactNode) => (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
const CalendarIcon = () =>
  icon(
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M8 2v4M16 2v4M3 10h18M9 15l2 2 4-4" />
    </>,
  )
const StarIcon = () => icon(<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />)
const HeartIcon = () => icon(<path d="M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.6 12 21 12 21z" />)
