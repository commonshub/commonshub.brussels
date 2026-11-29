/**
 * Todos the hub needs on given weekdays (settings.hub.recurringTodos): on
 * each of those days, from a set time in Brussels, the todo is added to the
 * hub's tasklist once, by "Commons Hub". Putting the trash out on Sundays
 * (white and blue bags) and Wednesdays (white, orange and yellow bags).
 */

import settings from "@/settings/settings.json"

import { dayKey } from "./events-board-format"
import { addTask, loadTasks } from "./hub-tasklist"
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

/** What this process added, by day: a relay that answers with nothing must not make it add the same todo again. */
const added = new Map<string, Set<string>>()

/** Add whatever is due (checked every quarter of an hour by instrumentation.ts). */
export async function addRecurringTodos(now = Date.now()): Promise<string[]> {
  if (RECURRING.length === 0) return []
  const today = dayKey(now)
  for (const day of added.keys()) if (day !== today) added.delete(day)
  const done = added.get(today) ?? new Set<string>()
  added.set(today, done)
  const due = dueRecurring(RECURRING, await loadTasks(), now).filter((t) => !done.has(t))
  for (const title of due) {
    done.add(title)
    await addTask(title, { name: "Commons Hub" })
  }
  return due
}
