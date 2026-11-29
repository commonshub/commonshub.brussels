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
import { dayKey } from "./events-board-format"
import { checkInsOn } from "./hub-checkins"
import { loadTasks, TASKLIST_URL } from "./hub-tasklist"
import { andList, type HubEvent, type HubGap, type HubPerson, type HubShift, type HubToday, type HubUpcoming, type HubVisitor } from "./hub-types"
import { REWARD_PER_HOUR } from "./shifts-service"
import { SHIFT_LEAD_MINUTES, shiftFor, START_STEP, uncovered, type TabletBooking, type TabletDay } from "./tablet"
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

/** A booking as the hub screen shows it, with who stewards it. */
export function toEvent(b: TabletBooking, day: TabletDay, now = Date.now()): HubEvent {
  const during = day.shifts.filter((s) => s.startMs < b.endMs && s.endMs > b.startMs)
  const shift = shiftFrom(uncovered(b, day.shifts) ?? b, now)
  return {
    id: b.id,
    title: b.title,
    rooms: b.rooms,
    startMs: b.startMs,
    endMs: b.endMs,
    booking: b.rooms.length > 0,
    needsSteward: !b.cancelled && uncovered(b, day.shifts) !== null,
    ...(b.cancelled ? { cancelled: true } : {}),
    stewards: [...new Set(during.flatMap((s) => s.people.map((p) => p.name)))],
    shift: { day: day.day, ...shift },
    reward: shift.hours * REWARD_PER_HOUR,
  }
}

/** The parts of today that need a steward and have none, merged when they touch. */
export function gapsOf(day: TabletDay, now = Date.now()): HubGap[] {
  const out: HubGap[] = []
  for (const b of day.bookings) {
    if (b.cancelled) continue
    const found = uncovered(b, day.shifts)
    if (!found || found.endMs <= now) continue
    // What is left of it: a stretch that began this morning needs someone from now on.
    const gap = { startMs: Math.max(found.startMs, now), endMs: found.endMs }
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

/** Today's visitors: the door's, then who checked in on the tablet; each person once, at their first arrival. */
async function visitorsToday(day: string, now: Date, withIntros: boolean): Promise<HubVisitor[]> {
  const [door, checkIns] = await Promise.all([loadDoorVisitors(undefined, now).catch(() => []), checkInsOn(day).catch(() => [])])
  const people = contributors()
  const byKey = new Map<string, HubVisitor>()
  const add = (v: HubVisitor) => {
    const prev = byKey.get(v.key)
    if (!prev) byKey.set(v.key, v)
    else if (v.arrivedAt < prev.arrivedAt) byKey.set(v.key, { ...prev, arrivedAt: v.arrivedAt })
  }
  for (const v of door) {
    const key = v.discordId ? `discord:${v.discordId}` : `guest:${v.name.toLowerCase()}`
    add({ key, name: v.name, ...(v.discordId ? { discordId: v.discordId } : {}), avatar: v.avatar, arrivedAt: v.arrivedAt, guest: v.guest, ...(v.profileUrl ? { profileUrl: v.profileUrl } : {}) })
  }
  for (const c of checkIns) add({ key: c.key, name: c.name, ...(c.discordId ? { discordId: c.discordId } : {}), avatar: null, arrivedAt: c.at, guest: !c.discordId })
  const list = [...byKey.values()].sort((a, b) => a.arrivedAt - b.arrivedAt)
  // Names, avatars and introductions from the community's list, else from Discord.
  await Promise.all(
    list.map(async (v) => {
      if (!v.discordId) return
      const c = people.get(v.discordId)
      let username = c?.profile?.username ?? c?.username
      v.name = c?.displayName || v.name
      v.avatar = v.avatar || c?.avatar || null
      if (!v.avatar || !username) {
        const m = await lookupMember(v.discordId).catch(() => null)
        if (m) {
          v.avatar ||= m.avatar ?? null
          username ||= m.username
          if (!c) v.name = m.name || v.name
        }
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
  const [tablet, visitors, tasks] = await Promise.all([
    loadTablet(0, now.getTime(), tier),
    visitorsToday(day, now, opts.trusted),
    loadTasks().then(
      (t) => ({ ok: true as const, t }),
      (error) => (console.error("[hub] tasklist unreachable:", error), { ok: false as const, t: [] }),
    ),
  ])
  const today = tablet.days.find((d) => d.day === day) ?? { day, bookings: [], shifts: [] }
  const shifts: HubShift[] = today.shifts.map((s) => ({ startMs: s.startMs, endMs: s.endMs, people: s.people.map((p) => ({ name: p.name, avatar: p.avatar ?? null, ...(/^\d{5,25}$/.test(p.id) ? { discordId: p.id } : {}) })) }))
  return {
    day,
    now: now.getTime(),
    trusted: opts.trusted,
    ...(opts.me ? { me: opts.me } : {}),
    visitors: opts.trusted ? visitors : [],
    peopleCount: visitors.length,
    events: today.bookings.map((b) => toEvent(b, today, now.getTime())),
    shifts,
    gaps: gapsOf(today, now.getTime()),
    todos: tasks.t.filter((t) => !t.done).sort((a, b) => a.createdAt - b.createdAt),
    // Done today (in Brussels), latest first.
    doneToday: tasks.t.filter((t) => t.done && !!t.doneAt && dayKey(t.doneAt) === day).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
    ...(tasks.ok ? {} : { todosUnavailable: true }),
    tasklistUrl: TASKLIST_URL,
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
