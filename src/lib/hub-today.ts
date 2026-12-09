/**
 * Everything "Today at the Commons Hub" shows (lib/hub-types.ts), gathered
 * server side: who came in (the door's log, and who checked in on the
 * tablet), today's events and bookings with who is on shift, the stretches
 * nobody covers yet, and the hub's todo list (lib/hub-tasklist.ts).
 *
 * Names and introductions are members-only: on the hub's paired tablet, or
 * for a member signed in (/today). Anyone else gets how many people are in,
 * and the rest.
 */

import settings from "@/settings/settings.json"

import { readTierJson } from "./dataset"
import { lookupMember } from "./day-data"
import { loadDoorVisitors } from "./door-today"
import { brusselsMs, dayKey } from "./events-board-format"
import { checkInsOn, checkOutsOn } from "./hub-checkins"
import { trustedKeys } from "./nostr-trust"
import { siteIdentity } from "./nostr-server"
import { RECURRING, staleRecurring } from "./hub-recurring"
import { loadTasks, personPubkey, TASKLIST_URL } from "./hub-tasklist"
import { andList, isMine, orderTodos, personKey, stillHere, type HubEvent, type HubGap, type HubPerson, type HubShift, type HubToday, type HubUpcoming, type HubVisitor } from "./hub-types"
import { REWARD_PER_HOUR } from "./shifts-service"
import { minutesOf, SHIFT_LEAD_MINUTES, shiftFor, START_STEP, uncovered, type TabletBooking, type TabletDay } from "./tablet"
import { loadTablet, readIntro } from "./tablet-data"

const TZ = "Europe/Brussels"
const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ })
export const WELCOME_MINUTES = (settings as { hub?: { welcomeMinutes?: number } }).hub?.welcomeMinutes ?? 5

interface Contributor {
  id: string
  username?: string
  displayName?: string
  avatar?: string | null
  profile?: { username?: string }
}

function contributors(): Map<string, Contributor> {
  return new Map((readTierJson<{ contributors?: Contributor[] }>("public", "contributors.json")?.contributors ?? []).map((c) => [c.id, c]))
}

/**
 * The shift to offer for what is left of a stretch of time: as the tablet
 * offers it (half an hour before, up to four hours), but never starting in the
 * past: once it has begun, from the next half hour.
 */
export function shiftFrom(w: { startMs: number; endMs: number }, now = Date.now()): { start: number; hours: number } {
  if (w.startMs - SHIFT_LEAD_MINUTES * 60_000 >= now) return shiftFor(w)
  const next = Math.ceil(now / (START_STEP * 60_000)) * START_STEP * 60_000
  return shiftFor({ startMs: next + SHIFT_LEAD_MINUTES * 60_000, endMs: Math.max(w.endMs, next + 3_600_000) })
}

/**
 * The part of a booking still needing a steward, from now on (null when
 * someone covers it to the end, or it is over). It is shown from when it
 * really started: the end of the last shift before now, or the booking's start.
 */
export function stillUncovered(b: { startMs: number; endMs: number }, shifts: Array<{ startMs: number; endMs: number }>, now = Date.now()): { startMs: number; endMs: number } | null {
  if (b.endMs <= now) return null
  const from = Math.max(b.startMs, now)
  const gap = uncovered({ startMs: from, endMs: b.endMs }, shifts)
  if (!gap) return null
  if (gap.startMs > from) return gap
  const lastEnd = shifts.filter((s) => s.endMs <= from && s.endMs > b.startMs).reduce((m, s) => Math.max(m, s.endMs), b.startMs)
  return { startMs: Math.min(lastEnd, gap.startMs), endMs: gap.endMs }
}

/** A booking as the hub screen shows it, with who stewards it. */
export function toEvent(b: TabletBooking, day: TabletDay, now = Date.now()): HubEvent {
  const during = day.shifts.filter((s) => s.startMs < b.endMs && s.endMs > b.startMs)
  // Only what asks for one: its calendar description says "Steward(s) needed" (and not "No steward needed"), as on /tablet/shifts.
  const open = b.cancelled || b.noSteward || !b.stewardNeeded ? null : stillUncovered(b, day.shifts, now)
  const shift = shiftFrom(open ?? b, now)
  return {
    id: b.id,
    title: b.title,
    rooms: b.rooms,
    startMs: b.startMs,
    endMs: b.endMs,
    booking: b.rooms.length > 0,
    needsSteward: open !== null,
    ...(b.cancelled ? { cancelled: true } : {}),
    ...(b.noSteward ? { noSteward: true } : {}),
    ...(b.description ? { description: b.description } : {}),
    ...(b.url ? { url: b.url } : {}),
    ...(b.stewardNeeded ? { asksSteward: true } : {}),
    stewards: [...new Set(during.flatMap((s) => s.people.map((p) => p.name)))],
    shift: { day: day.day, ...shift },
    reward: shift.hours * REWARD_PER_HOUR,
  }
}

/** Joining a shift under way: from the next half hour to its end (one to four hours), or null when too little is left. */
export function joinFrom(endMs: number, day: string, now = Date.now()): { day: string; start: number; hours: number } | null {
  const next = Math.ceil(now / (START_STEP * 60_000)) * START_STEP * 60_000
  const hours = Math.min(4, Math.round((endMs - next) / 3_600_000))
  if (hours < 1) return null
  return { day, start: minutesOf(next), hours }
}

/** The parts of today that need a steward and have none, merged when they touch. */
export function gapsOf(day: TabletDay, now = Date.now()): HubGap[] {
  const out: HubGap[] = []
  for (const b of day.bookings) {
    if (b.cancelled || b.noSteward || !b.stewardNeeded) continue
    const gap = stillUncovered(b, day.shifts, now)
    if (!gap) continue
    const last = out.at(-1)
    if (last && gap.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, gap.endMs)
      continue
    }
    out.push({ ...gap, why: `${b.title} at ${hm(b.startMs)}`, shift: { day: day.day, start: 0, hours: 0 } })
  }
  // The shift to offer, for each whole gap once merged.
  for (const g of out) g.shift = { day: day.day, ...shiftFrom(g, now) }
  return out
}

/** Discord members looked up, for an hour (the tablet asks every twenty seconds). */
const members = new Map<string, { at: number; m: Awaited<ReturnType<typeof lookupMember>> }>()
async function member(id: string) {
  const hit = members.get(id)
  if (hit && Date.now() - hit.at < 3_600_000) return hit.m
  const m = await lookupMember(id).catch(() => null)
  members.set(id, { at: Date.now(), m })
  return m
}

/** Today's visitors: the door's, then who checked in on the tablet; each person once, at their first arrival. */
async function visitorsToday(day: string, now: Date, withIntros: boolean): Promise<HubVisitor[]> {
  const [door, checkIns, outs] = await Promise.all([loadDoorVisitors(undefined, now).catch(() => []), checkInsOn(day).catch(() => []), checkOutsOn(day).catch(() => new Map<string, number>())])
  const lastSeen = new Map<string, number>()
  const seen = (key: string, at: number) => lastSeen.set(key, Math.max(lastSeen.get(key) ?? 0, at))
  const people = contributors()
  const byKey = new Map<string, HubVisitor>()
  const add = (v: HubVisitor) => {
    const prev = byKey.get(v.key)
    if (!prev) byKey.set(v.key, v)
    else if (v.arrivedAt < prev.arrivedAt) byKey.set(v.key, { ...prev, arrivedAt: v.arrivedAt })
  }
  for (const v of door) {
    const key = personKey(v.discordId ? { discordId: v.discordId, name: v.name } : { name: v.name })
    seen(key, v.lastSeenAt ?? v.arrivedAt)
    add({ key, name: v.name, ...(v.discordId ? { discordId: v.discordId } : {}), avatar: v.avatar, arrivedAt: v.arrivedAt, guest: v.guest, ...(v.profileUrl ? { profileUrl: v.profileUrl } : {}) })
  }
  for (const c of checkIns) seen(c.key, c.lastAt)
  for (const c of checkIns) add({ key: c.key, name: c.name, ...(c.discordId ? { discordId: c.discordId } : {}), avatar: null, arrivedAt: c.at, guest: !c.discordId })
  const list = stillHere([...byKey.values()], lastSeen, outs).sort((a, b) => a.arrivedAt - b.arrivedAt)
  // Names, avatars and introductions from the community's list, else from Discord.
  await Promise.all(
    list.map(async (v) => {
      if (!v.discordId) return
      const c = people.get(v.discordId)
      let username = c?.profile?.username ?? c?.username
      v.name = c?.displayName || v.name
      // Their Discord avatar as it is now (the door's page and the community list can lag behind a change).
      const m = await member(v.discordId)
      v.avatar = m?.avatar || v.avatar || c?.avatar || null
      if (m) {
        username ||= m.username
        if (!c) v.name = m.name || v.name
      }
      v.profileUrl ||= `/members/${encodeURIComponent(c?.profile?.username ?? c?.username ?? v.discordId)}`
      if (withIntros) {
        const intro = readIntro(username)
        if (intro) v.intro = intro
      }
    }),
  )
  return list
}

export async function loadHubToday(opts: { trusted: boolean; me?: HubToday["me"]; now?: Date }): Promise<HubToday> {
  const now = opts.now ?? new Date()
  const day = dayKey(now.getTime())
  const tier = opts.trusted ? "members" : "public"
  const [tablet, visitors, tasks, trusted] = await Promise.all([
    // From midnight: today's finished shifts and events stay (who stewarded this morning).
    loadTablet(0, brusselsMs(day, "00:00"), tier),
    visitorsToday(day, now, opts.trusted),
    loadTasks().then(
      (t) => ({ ok: true as const, t }),
      (error) => (console.error("[hub] tasklist unreachable:", error), { ok: false as const, t: [] }),
    ),
    trustedKeys().catch(() => new Set<string>()),
  ])
  const today = tablet.days.find((d) => d.day === day) ?? { day, bookings: [], shifts: [] }
  const shifts: HubShift[] = today.shifts.map((s) => ({ startMs: s.startMs, endMs: s.endMs, people: s.people.map((p) => ({ name: p.name, avatar: p.avatar ?? null, ...(/^\d{5,25}$/.test(p.id) ? { discordId: p.id } : {}) })) }))
  const t = now.getTime()
  const stale = new Set(staleRecurring(RECURRING, tasks.t, t).map((x) => x.id))
  const current = today.shifts.filter((s) => s.startMs <= t && s.endMs > t)
  const myKey = opts.me ? (() => { try { return personPubkey(opts.me!) } catch { return undefined } })() : undefined
  const joinShift = current.length ? joinFrom(Math.max(...current.map((s) => s.endMs)), day, t) : null
  return {
    day,
    now: now.getTime(),
    ...(joinShift ? { joinShift: { ...joinShift, names: [...new Set(current.flatMap((s) => s.people.map((p) => p.name)))] } } : {}),
    startShift: { day, ...shiftFrom({ startMs: t, endMs: t + 3 * 3_600_000 }, t), hours: 3 },
    trusted: opts.trusted,
    ...(opts.me ? { me: opts.me } : {}),
    visitors: opts.trusted ? visitors : [],
    peopleCount: visitors.length,
    events: today.bookings.map((b) => toEvent(b, today, now.getTime())),
    shifts,
    gaps: gapsOf(today, now.getTime()),
    // Not a recurring todo left open from an earlier day (Sunday's trash on Monday): those are being removed.
    todos: orderTodos(tasks.t.filter((t) => !t.done && !stale.has(t.id)), (x) => isMine(x, { myTaskKey: myKey, discordId: opts.me?.discordId })),
    ...(myKey ? { myTaskKey: myKey } : {}),
    // For the device to fold the list itself (lib/hub-events), from its own copy of the events.
    trustedKeys: [...trusted],
    hiddenTaskIds: [...stale],
    ...(siteIdentity() ? { sitePubkey: siteIdentity()!.pubkey } : {}),
    // Done today (in Brussels), latest first.
    doneToday: tasks.t.filter((t) => t.done && !!t.doneAt && dayKey(t.doneAt) === day).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
    ...(tasks.ok ? {} : { todosUnavailable: true }),
    tasklistUrl: TASKLIST_URL,
    introductionsUrl: `https://discord.com/channels/${settings.discord.guildId}/${settings.discord.channels.introductions}`,
    rewardPerHour: REWARD_PER_HOUR,
    welcomeMinutes: WELCOME_MINUTES,
  }
}

/** The next two weeks, for "All upcoming events": everything that needs or has a steward. */
export async function loadHubUpcoming(opts: { trusted: boolean; now?: Date }): Promise<HubUpcoming> {
  const now = (opts.now ?? new Date()).getTime()
  const tier = opts.trusted ? "members" : "public"
  const weeks = await Promise.all([loadTablet(0, now, tier), loadTablet(1, now, tier)])
  const days = weeks.flatMap((w) => w.days).map((d) => ({ day: d.day, events: d.bookings.map((b) => toEvent(b, d, now)) }))
  return { days: days.filter((d) => d.events.length) }
}

/** "Ana", "Ana and Leo": the people an action names. */
export const namesOf = (people: HubPerson[]) => andList(people.map((p) => p.name))
