/**
 * /book and the dashboard's Book a room: the end follows the start and the duration, and what
 * the booker told us (people, options, a private event, notes) goes to the hub in the booking's notes.
 */
import { describe, expect, test } from "@jest/globals"

import { plusHours, roomNotes } from "@/lib/hub-booking"
import { pickFields } from "@/lib/token-bot"

describe("room booking", () => {
  test("the end: start plus the duration, never past midnight", () => {
    expect(plusHours("14:30", 1.5)).toBe("16:00")
    expect(plusHours("09:00", 0.5)).toBe("09:30")
    expect(plusHours("22:00", 3)).toBe("23:59")
  })

  test("the notes: people, options, private, then what they wrote", () => {
    expect(roomNotes({ people: "12", extras: ["Projector", "Coffee & tea"], isPrivate: true, notes: " We bring a cake. " })).toBe("12 people · Projector · Coffee & tea · Private event\nWe bring a cake.")
    expect(roomNotes({ people: "1", extras: [], isPrivate: false, notes: "" })).toBe("1 person")
    expect(roomNotes({ people: "", extras: [], isPrivate: false, notes: "" })).toBe("")
  })

  test("the notes reach the bot, longer than the other fields", () => {
    const long = "x".repeat(1500)
    expect((pickFields("paybook", { notes: long, title: long }).notes as string).length).toBe(1000)
    expect((pickFields("paybook", { notes: long, title: long }).title as string).length).toBe(200)
    expect(pickFields("book", { notes: "8 people" }).notes).toBe("8 people")
  })
})
