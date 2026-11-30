/**
 * Todos the hub needs on given weekdays (settings.hub.recurringTodos): on
 * each of those days, from a set time in Brussels, the todo is added to the
 * hub's tasklist once, by "Commons Hub". Putting the trash out on Sundays
 * (white and blue bags) and Wednesdays (white, orange and yellow bags).
 * One still open the next day is no longer to do: it leaves the list.
 */

import settings from "@/settings/settings.json"

import { dayKey } from "./events-board-format"
import { actOn, addTask, loadTasks } from "./hub-tasklist"
import type { HubTask } from "./hub-types"

export interface RecurringTodo {
  /** 0 = Sunday … 6 = Saturday, in Brussels. */
  weekdays: number[]
  /** "08:00": not added before then. */
  from: string
  title: string
}

export const RECURRING: RecurringTodo[] = (settings as { hub?: { recurringTodos?: RecurringTodo[] } }).hub?.recurringTodos ?? []

const brussels = (ms: number) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Brussels" }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]))
  return { weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday), time: `${parts.hour}:${parts.minute}` }
}

/** The titles to add now: due today, past their time, and not on the list yet today. */
export function dueRecurring(rules: RecurringTodo[], tasks: HubTask[], now = Date.now()): string[] {
  const { weekday, time } = brussels(now)
  const today = dayKey(now)
  const addedToday = new Set(tasks.filter((t) => dayKey(t.createdAt) === today).map((t) => t.title.trim().toLowerCase()))
  return rules.filter((r) => r.weekdays.includes(weekday) && time >= r.from && !addedToday.has(r.title.trim().toLowerCase())).map((r) => r.title)
}

/** The name the hub's own todos are added under. */
const HUB = { name: "Commons Hub" }

/** The hub's recurring todos still open from an earlier day: Sunday's trash is not Monday's todo. */
export function staleRecurring(rules: RecurringTodo[], tasks: HubTask[], now = Date.now()): HubTask[] {
  const today = dayKey(now)
  const titles = new Set(rules.map((r) => r.title.trim().toLowerCase()))
  return tasks.filter((t) => !t.done && t.createdBy === HUB.name && titles.has(t.title.trim().toLowerCase()) && dayKey(t.createdAt) < today)
}

/** What this process added, by day: a relay that answers with nothing must not make it add the same todo again. */
const added = new Map<string, Set<string>>()

/** Add whatever is due (checked every quarter of an hour by instrumentation.ts). */
export async function addRecurringTodos(now = Date.now()): Promise<string[]> {
  if (RECURRING.length === 0) return []
  const today = dayKey(now)
  for (const day of added.keys()) if (day !== today) added.delete(day)
  const done = added.get(today) ?? new Set<string>()
  added.set(today, done)
  const tasks = await loadTasks()
  // Yesterday's, never done: deleted by the hub, which created them (so they leave tasklist.sh too).
  for (const t of staleRecurring(RECURRING, tasks, now)) await actOn(t.id, "delete", HUB).catch((error) => console.error("[hub] could not remove a past recurring todo:", error))
  const due = dueRecurring(RECURRING, tasks, now).filter((t) => !done.has(t))
  for (const title of due) {
    done.add(title)
    await addTask(title, HUB)
  }
  return due
}
