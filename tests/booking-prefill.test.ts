import { describe, expect, test } from "@jest/globals"

import { prefillFrom } from "@/components/booking/use-booking-request"

describe("member booking prefill from a booking form", () => {
  test("room, day, start, and the end from the duration", () => {
    expect(prefillFrom({ email: "a@b.c", room: "satoshi", dateTime: "2027-01-14T09:00", duration: "8", organisation: "RCR²" })).toEqual({
      room: "satoshi",
      date: "2027-01-14",
      time: "09:00",
      endTime: "17:00",
      title: "RCR²",
    })
  })
  test("half hours, and never past 23:30", () => {
    expect(prefillFrom({ email: "a@b.c", room: "ostrom", dateTime: "2027-01-14T10:30", duration: 1.5 }).endTime).toBe("12:00")
    expect(prefillFrom({ email: "a@b.c", room: "ostrom", dateTime: "2027-01-14T20:00", duration: 8 }).endTime).toBe("23:30")
  })
})
