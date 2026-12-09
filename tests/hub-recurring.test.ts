/**
 * @jest-environment node
 */
import { describe, expect, jest, test } from "@jest/globals"

jest.mock("@/lib/nostr-trust", () => ({ trustedKeys: async () => new Set<string>() }))
jest.mock("@/lib/hub-tasklist", () => ({ addTask: async () => ({}), loadTasks: async () => [] }))
/* eslint-disable @typescript-eslint/no-require-imports */
const { dueRecurring, staleRecurring, RECURRING } = require("@/lib/hub-recurring") as typeof import("@/lib/hub-recurring")
const { brusselsMs } = require("@/lib/events-board-format") as typeof import("@/lib/events-board-format")
/* eslint-enable @typescript-eslint/no-require-imports */

const SUNDAY = "Put out the trash after 6pm: white and blue bags"
const WEDNESDAY = "Put out the trash after 6pm: white, orange and yellow bags"
const task = (title: string, createdAt: number) => ({ id: "x", title, createdAt, done: false, doneBy: [] })

describe("the hub's recurring todos", () => {
  test("settings: trash on Sundays (white and blue) and Wednesdays (white, orange and yellow)", () => {
    expect(RECURRING.map((r) => [r.weekdays, r.title])).toEqual([
      [[0], SUNDAY],
      [[3], WEDNESDAY],
    ])
  })

  test("on its day from its time, once", () => {
    const sunday = "2026-11-29"
    expect(dueRecurring(RECURRING, [], brusselsMs(sunday, "07:30"))).toEqual([])
    expect(dueRecurring(RECURRING, [], brusselsMs(sunday, "08:15"))).toEqual([SUNDAY])
    expect(dueRecurring(RECURRING, [task(SUNDAY, brusselsMs(sunday, "08:15"))], brusselsMs(sunday, "12:00"))).toEqual([])
    // Last week's one doesn't count.
    expect(dueRecurring(RECURRING, [task(SUNDAY, brusselsMs("2026-11-22", "08:15"))], brusselsMs(sunday, "12:00"))).toEqual([SUNDAY])
    expect(dueRecurring(RECURRING, [], brusselsMs("2026-12-02", "09:00"))).toEqual([WEDNESDAY])
    expect(dueRecurring(RECURRING, [], brusselsMs("2026-12-01", "09:00"))).toEqual([])
  })

  test("one still open the next day leaves the list; a done one, someone else's, or today's stays", () => {
    const sunday = brusselsMs("2026-11-29", "08:15")
    const monday = brusselsMs("2026-11-30", "13:30")
    const open = { ...task(SUNDAY, sunday), id: "a", createdBy: "Commons Hub" }
    expect(staleRecurring(RECURRING, [open], monday).map((t) => t.id)).toEqual(["a"])
    expect(staleRecurring(RECURRING, [open], brusselsMs("2026-11-29", "23:50"))).toEqual([])
    expect(staleRecurring(RECURRING, [{ ...open, done: true }], monday)).toEqual([])
    expect(staleRecurring(RECURRING, [{ ...open, createdBy: "Ana" }], monday)).toEqual([])
    expect(staleRecurring(RECURRING, [{ ...open, title: "Water the plants" }], monday)).toEqual([])
  })
})
