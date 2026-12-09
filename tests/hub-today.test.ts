/**
 * @jest-environment node
 */
import { describe, expect, jest, test } from "@jest/globals"

// What hub-today reads from the outside world is not needed for these rules.
jest.mock("@/lib/nostr-trust", () => ({ trustedKeys: async () => new Set<string>() }))
jest.mock("@/lib/nostr-server", () => ({ siteIdentity: () => null }))
jest.mock("@/lib/day-data", () => ({ lookupMember: async () => null }))
jest.mock("@/lib/door-today", () => ({ loadDoorVisitors: async () => [] }))
jest.mock("@/lib/hub-checkins", () => ({ checkInsOn: async () => [] }))
jest.mock("@/lib/hub-tasklist", () => ({ loadTasks: async () => [], TASKLIST_URL: "" }))
jest.mock("@/lib/tablet-data", () => ({ loadTablet: async () => ({ days: [] }), readIntro: () => undefined }))
jest.mock("@/lib/shifts-service", () => ({ REWARD_PER_HOUR: 1 }))

import type { TabletBooking, TabletDay } from "@/lib/tablet"
/* eslint-disable @typescript-eslint/no-require-imports */
const { brusselsMs } = require("@/lib/events-board-format") as typeof import("@/lib/events-board-format")
const { gapsOf, joinFrom, shiftFrom, stillUncovered, toEvent } = require("@/lib/hub-today") as typeof import("@/lib/hub-today")
/* eslint-enable @typescript-eslint/no-require-imports */

const day = "2026-11-27"
const at = (hhmm: string) => brusselsMs(day, hhmm)
const booking = (id: string, from: string, to: string, extra: Partial<TabletBooking> = {}): TabletBooking => ({ id, title: id, rooms: ["Angel Room"], startMs: at(from), endMs: at(to), stewardNeeded: true, ...extra })
const shift = (from: string, to: string, name: string) => ({ startMs: at(from), endMs: at(to), people: [{ id: name, name }], ids: [name] })

describe("Today at the Commons Hub: what needs a steward", () => {
  const d: TabletDay = {
    day,
    bookings: [booking("Workshop", "10:00", "12:00"), booking("Rental", "16:00", "19:00"), booking("Dinner", "18:30", "21:00"), booking("Off", "13:00", "14:00", { title: "Off (cancelled)", cancelled: true })],
    shifts: [shift("09:30", "12:30", "Ana")],
  }

  test("an event covered by a shift has its steward; one without needs one, and says what the shift earns", () => {
    const [workshop, rental] = d.bookings.map((b) => toEvent(b, d, at("08:00")))
    expect(workshop).toMatchObject({ needsSteward: false, stewards: ["Ana"], booking: true })
    expect(rental).toMatchObject({ needsSteward: true, stewards: [], shift: { day, start: 15 * 60 + 30, hours: 4 } })
    expect(rental.reward).toBe(4)
    expect(toEvent(d.bookings[3], d, at("08:00"))).toMatchObject({ needsSteward: false, cancelled: true })
  })

  test("a weekly community gathering (the Heartbeat) needs no steward: no gap, nothing to sign up for", () => {
    const heartbeat = booking("Heartbeat", "12:30", "14:00", { noSteward: true, description: "Community lunch" })
    const monday: TabletDay = { day, bookings: [heartbeat], shifts: [] }
    expect(toEvent(heartbeat, monday, at("08:00"))).toMatchObject({ needsSteward: false, noSteward: true, description: "Community lunch" })
    expect(gapsOf(monday, at("08:00"))).toEqual([])
  })

  test("the gaps of the day, merged when they touch, cancelled bookings left out", () => {
    const gaps = gapsOf(d, at("08:00"))
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toMatchObject({ startMs: at("16:00"), endMs: at("21:00"), why: "Rental at 16:00" })
  })

  test("once a stretch has begun, it shows from its real start; the shift offered starts at the next half hour", () => {
    const [gap] = gapsOf(d, at("17:10"))
    expect(gap).toMatchObject({ startMs: at("16:00"), endMs: at("21:00") })
    expect(gap.shift).toMatchObject({ start: 17 * 60 + 30, hours: 4 })
    expect(gapsOf(d, at("21:30"))).toHaveLength(0)
    expect(shiftFrom({ startMs: at("16:00"), endMs: at("19:00") }, at("08:00"))).toEqual({ start: 15 * 60 + 30, hours: 4 })
  })

  test("this afternoon, after Miriam's and Jana's shifts: the gap since Jana left, a shift from the next half hour", () => {
    const vision = booking("Strategic Foresight Vision", "09:00", "18:00", { rooms: ["Ostrom Room"] })
    const day2: TabletDay = { day, bookings: [vision], shifts: [shift("09:00", "12:00", "Miriam"), shift("12:00", "15:00", "Jana")] }
    const now = at("15:53")
    expect(stillUncovered(vision, day2.shifts, now)).toEqual({ startMs: at("15:00"), endMs: at("18:00") })
    const [gap] = gapsOf(day2, now)
    expect(gap).toMatchObject({ startMs: at("15:00"), endMs: at("18:00"), shift: { start: 16 * 60, hours: 2 } })
    expect(toEvent(vision, day2, now)).toMatchObject({ needsSteward: true, stewards: ["Miriam", "Jana"] })
    expect(toEvent(vision, day2, at("18:30")).needsSteward).toBe(false)
  })

  test("joining a shift under way: from the next half hour to its end", () => {
    expect(joinFrom(at("18:00"), day, at("15:53"))).toEqual({ day, start: 16 * 60, hours: 2 })
    expect(joinFrom(at("16:15"), day, at("15:53"))).toBeNull()
  })
})

describe("only what asks for a steward needs one", () => {
  it("a booking whose description does not ask is no gap and needs nobody", () => {
    const quiet = booking("Quiet", "10:00", "12:00", { stewardNeeded: false })
    const day: TabletDay = { day: "2026-11-27", label: "", shifts: [], bookings: [quiet] } as unknown as TabletDay
    expect(gapsOf(day, at("09:00"))).toEqual([])
    expect(toEvent(quiet, day, at("09:00")).needsSteward).toBe(false)
  })
})

describe("stillHere", () => {
  const { stillHere } = require("../src/lib/hub-types") as typeof import("../src/lib/hub-types")
  const v = [
    { key: "discord:1", arrivedAt: 100 },
    { key: "guest:ana", arrivedAt: 200 },
  ]
  it("keeps everyone when nobody checked out", () => {
    expect(stillHere(v, new Map(), new Map())).toHaveLength(2)
  })
  it("drops who checked out after they last came in", () => {
    expect(stillHere(v, new Map([["discord:1", 150]]), new Map([["discord:1", 300]])).map((x) => x.key)).toEqual(["guest:ana"])
  })
  it("shows them again once they come back in, or say they are here again", () => {
    expect(stillHere(v, new Map([["discord:1", 400]]), new Map([["discord:1", 300]]))).toHaveLength(2)
    expect(stillHere(v, new Map(), new Map([["discord:1", 0]]))).toHaveLength(2)
  })
})
