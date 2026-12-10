/**
 * Guest passes: a member buys a door link for a guest with their tokens on
 * Discord (commonshub/chb-backend, /guestpass). The member shares
 * commonshub.brussels/pass#<signed door-link parameters>&pass=half-day|day;
 * the page shows the pass and opens the real signed link. A room booked for
 * a guest without an email (/book, or the dashboard) gives the same page
 * with &pass=room&room=<room name>: no coworking cost on it.
 *
 * Everything sits in the URL fragment, which browsers never send to the
 * server: the website never receives, stores or logs the guest's name. The
 * door server checks the signature when the guest opens the door.
 */

export const DOOR_OPEN_URL = "https://door.commonshub.brussels/open"

/** The door accepts a signed link from 30 minutes before its start until 30 minutes after its end (token-bot signs the pass 30 minutes shorter at each end). */
export const DOOR_GRACE_MINUTES = 30

/** Desk coworking prices in euros: the day and half day VAT included, the month + VAT. */
export const COWORKING_EUR = { halfDay: 15, day: 25, month: 100 }

export const GUEST_PASS_TOKENS = { "half-day": 1, day: 2 } as const
export type PassLength = keyof typeof GUEST_PASS_TOKENS

/** "Half day: €15 (VAT incl.) or 1 token", "Full day: €25 (VAT incl.) or 2 tokens". */
export function passCost(length: PassLength): string {
  const tokens = GUEST_PASS_TOKENS[length]
  return length === "day"
    ? `Full day: €${COWORKING_EUR.day} (VAT incl.) or ${tokens} tokens`
    : `Half day: €${COWORKING_EUR.halfDay} (VAT incl.) or ${tokens} token`
}

/** The legal fine print under a pass (same as the guest email). */
export const PASS_DISCLAIMER =
  "Spaces paid with tokens are only offered when there is spare, unsold capacity, a bit like Too Good To Go: there's no guaranteed desk or room, and it is not a commercial rental. " +
  "Membership fees support the association and are not payment for a service; anything bought with money (coworking, renting a room, an event ticket) is invoiced separately, with VAT."

const SIGNED = ["name", "host", "reason", "timestamp", "startTime", "duration", "eventUrl", "booking", "sig"] as const

export interface Pass {
  guest: string
  host: string
  length: PassLength
  /** A room booking rather than a coworking pass: the room's name. */
  room?: string
  /** When the door opens for the guest, and until when. */
  from: Date
  until: Date
  /** The signed door link the button opens. */
  doorUrl: string
}

/** The pass in a /pass#… fragment, or null when something is missing. */
export function parsePass(fragment: string): Pass | null {
  const q = new URLSearchParams(fragment.replace(/^#/, ""))
  const name = q.get("name"), host = q.get("host"), start = Number(q.get("startTime")), duration = Number(q.get("duration"))
  if (!name || !host || !q.get("sig") || !q.get("reason") || !q.get("timestamp") || !Number.isFinite(start) || !(duration > 0)) return null
  const door = new URLSearchParams()
  for (const key of SIGNED) {
    const v = q.get(key)
    if (v !== null) door.set(key, v)
  }
  return {
    guest: name,
    host,
    length: q.get("pass") === "day" ? "day" : "half-day",
    ...(q.get("pass") === "room" ? { room: (q.get("room") || "A room").slice(0, 80) } : {}),
    ...passWindow(start, duration),
    doorUrl: `${DOOR_OPEN_URL}?${door.toString()}`,
  }
}

/** When the door opens for a booking (unix seconds, minutes): a little before it starts, until a little after. */
export function passWindow(startTime: number, duration: number): { from: Date; until: Date } {
  const grace = DOOR_GRACE_MINUTES * 60000
  return { from: new Date(startTime * 1000 - grace), until: new Date((startTime + duration * 60) * 1000 + grace) }
}

/** A pass link's preview from the bot (GET /p/<code>/summary): what and when, never who. */
export interface PassSummary {
  kind: "coworking" | "room"
  length?: PassLength
  room?: string
  startTime: number
  duration: number
}

const TZ = "Europe/Brussels"
export const passDay = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TZ })
export const passTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ })

/** "Coworking pass · half day" / "Room booking · Ostrom". */
export function passLabel(p: { room?: string; length?: PassLength }): string {
  return p.room ? `Room booking · ${p.room}` : `Coworking pass · ${p.length === "day" ? "full day" : "half day"}`
}

/** "Wednesday 9 December, 15:00–20:00" (and the last day when it ends on another). */
export function passWhen(from: Date, until: Date): string {
  const sameDay = passDay(from) === passDay(until)
  return `${passDay(from)}, ${passTime(from)}–${passTime(until)}${sameDay ? "" : ` (${passDay(until)})`}`
}

export type PassState = "upcoming" | "active" | "expired"
export function passState(p: Pick<Pass, "from" | "until">, now = new Date()): PassState {
  return now < p.from ? "upcoming" : now > p.until ? "expired" : "active"
}
