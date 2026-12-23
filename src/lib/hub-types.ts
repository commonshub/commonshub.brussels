/**
 * What the "Today at the Commons Hub" screen (/tablet on the hub's tablet,
 * /today for a signed-in member) reads and sends. Shared by the server
 * (lib/hub-today.ts, /api/hub/*) and the page (components/hub/hub-home.tsx),
 * so nothing here may import server code.
 */

/**
 * Someone at the hub, as the tablet names them: a member of the community's
 * Discord (by id), or anyone else by the name they typed (a guest).
 */
export type HubPerson = { discordId: string; name: string } | { discordId?: undefined; name: string }

/** Someone who came in today (through the door, or by checking in on the tablet). */
export interface HubVisitor {
  /** Stable for the day: `discord:<id>` or `guest:<name>`. */
  key: string
  name: string
  discordId?: string
  avatar: string | null
  /** Milliseconds: when they first came in today. */
  arrivedAt: number
  /** In with a link someone gave them, or checked in as a guest. */
  guest: boolean
  /** What they wrote in #introductions (members-only: on the paired tablet or for a signed-in member). */
  intro?: string
  /** Their page on the site, when they have one. */
  profileUrl?: string
  /** Steward, member…: shown under their name. */
  role?: string
}

export interface HubTask {
  id: string
  title: string
  createdAt: number
  createdBy?: string
  /** Who took it on (claimed), if anyone. */
  assignee?: string
  /** The assignee's and the creator's tasklist keys (public on the relays): "assigned to you", and who may delete it. */
  assigneeKey?: string
  creatorKey?: string
  /** Their Discord ids, when the event says (a device signs for whoever it names). */
  assigneeDiscordId?: string
  creatorDiscordId?: string
  /** Comments (details), oldest first, as on tasklist.sh. */
  comments?: HubComment[]
  done: boolean
  doneAt?: number
  /** Who did it: one name per person who marked it done. */
  doneBy: string[]
  /** The same people, with their Discord ids when the events say. */
  donePeople?: HubPerson[]
}

export interface HubComment {
  id: string
  by: string
  /** Milliseconds. */
  at: number
  text: string
}

/** Is this todo assigned to you: by your Discord id (signed on any device), your old derived key, or this device's key. */
export function isMine(t: Pick<HubTask, "assigneeKey"> & { assigneeDiscordId?: string }, me: { myTaskKey?: string; discordId?: string; deviceKey?: string }): boolean {
  if (t.assigneeDiscordId) return !!me.discordId && t.assigneeDiscordId === me.discordId
  return !!t.assigneeKey && (t.assigneeKey === me.myTaskKey || t.assigneeKey === me.deviceKey)
}

/**
 * The todo list's order: newest first, except that a todo assigned to you comes first, and one
 * someone else took goes last. `mine`: your tasklist key (older todos), or a test.
 */
export function orderTodos<T extends Pick<HubTask, "createdAt" | "assigneeKey" | "assignee"> & { assigneeDiscordId?: string }>(tasks: T[], mine?: string | ((t: T) => boolean)): T[] {
  const isMine = typeof mine === "function" ? mine : (t: T) => !!t.assigneeKey && !!mine && t.assigneeKey === mine
  const group = (t: T) => (isMine(t) ? 0 : t.assignee ? 2 : 1)
  return [...tasks].sort((a, b) => group(a) - group(b) || b.createdAt - a.createdAt)
}

export interface HubEvent {
  id: string
  title: string
  rooms: string[]
  startMs: number
  endMs: number
  /** A booking (room rented) rather than a public event. */
  booking: boolean
  /** Its description asks for a steward ("Steward needed") and nobody covers it yet. */
  needsSteward: boolean
  cancelled?: boolean
  /** One of the community's weekly gatherings (the Heartbeat…): it needs no steward. */
  noSteward?: boolean
  /** What it is about (plain text; members only: on the paired tablet or for a signed-in member). */
  description?: string
  /** The event's own page, when it has one. */
  url?: string
  /** Its description asks for a steward. */
  asksSteward?: boolean
  /** Names of who is on shift during it. */
  stewards: string[]
  /** The shift that would cover it (as /api/tablet/signup takes it). */
  shift: { day: string; start: number; hours: number }
  /** What stewarding it earns, in tokens. */
  reward: number
}

export interface HubShift {
  startMs: number
  endMs: number
  people: Array<{ name: string; avatar: string | null; discordId?: string }>
}

/** A stretch of today the hub is open with nobody on shift, during something that needs one. */
export interface HubGap {
  startMs: number
  endMs: number
  /** What it is for ("[Booking] at 16:00"). */
  why: string
  shift: { day: string; start: number; hours: number }
}

export interface HubToday {
  /** "2026-11-27", Brussels. */
  day: string
  now: number
  /** Someone is on shift right now: joining them (from the next half hour to the end of their shift). */
  joinShift?: { day: string; start: number; hours: number; names: string[] }
  /** Nobody on shift now: starting one from the next half hour. */
  startShift: { day: string; start: number; hours: number }
  /** Members-only data shown (names, introductions): the paired tablet, or a member signed in. */
  trusted: boolean
  /** On /today: who is looking (every action is theirs, nobody is asked who they are). */
  me?: HubPerson & { avatar: string | null }
  /** Who came in today, first arrival first (empty unless trusted: `peopleCount` says how many). */
  visitors: HubVisitor[]
  peopleCount: number
  events: HubEvent[]
  shifts: HubShift[]
  gaps: HubGap[]
  /** Open todos: yours first, then newest first, those someone else took last (orderTodos). */
  todos: HubTask[]
  /** On /today: your tasklist key (todos assigned before devices signed), to tell the todos assigned to you. */
  myTaskKey?: string
  /** The keys the site vouches for (members' devices, the hub's tablet): their deletes and check-ins count. */
  trustedKeys?: string[]
  /** Todos not to show (a recurring one left open from an earlier day, being removed). */
  hiddenTaskIds?: string[]
  /** The site's key: check-ins are encrypted to it. */
  sitePubkey?: string
  doneToday: HubTask[]
  /** The tasklist is unreachable right now. */
  todosUnavailable?: boolean
  /** The hub's tasklist on tasklist.sh. */
  tasklistUrl: string
  /** The #introductions channel on the community's Discord. */
  introductionsUrl: string
  rewardPerHour: number
  welcomeMinutes: number
}

/** Two weeks of what is on at the hub, for "All upcoming events". */
export interface HubUpcoming {
  days: Array<{ day: string; events: HubEvent[] }>
}

export type HubAction =
  | { type: "checkin"; person?: HubPerson }
  | { type: "checkout"; person?: HubPerson }
  | { type: "add"; title: string; assignee?: HubPerson; by?: HubPerson }
  | { type: "claim"; taskId: string; person?: HubPerson }
  | { type: "done"; taskId: string; people?: HubPerson[] }
  | { type: "contribution"; title: string; taskId?: string; people?: HubPerson[]; minutes?: number }
  | { type: "thanks"; to: HubPerson[]; message: string; from?: HubPerson }

/** "Ana", "Ana and Leo", "Ana, Leo and Sara". */
export function andList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/** The key a person goes by for the day. */
export const personKey = (p: HubPerson) => (p.discordId ? `discord:${p.discordId}` : `guest:${p.name.trim().toLowerCase().replace(/\s+/g, " ")}`)

/**
 * Who is still in the space: everyone but those who checked out since they
 * last came in (`lastSeen`: when the door last let them in, or they said
 * "I'm here"). Coming in again after checking out shows them again.
 */
export function stillHere<V extends { key: string; arrivedAt: number }>(visitors: V[], lastSeen: Map<string, number>, checkedOut: Map<string, number>): V[] {
  return visitors.filter((v) => (checkedOut.get(v.key) ?? 0) <= (lastSeen.get(v.key) ?? v.arrivedAt))
}
