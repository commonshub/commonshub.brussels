import { overlaps } from "@/components/booking/room-fields"

describe("overlaps", () => {
  const busy = [{ start: "2026-12-08T10:00:00+01:00", end: "2026-12-08T12:00:00+01:00" }]
  it("sees a booking that overlaps", () => {
    expect(overlaps("2026-12-08T11:00:00+01:00", "2026-12-08T13:00:00+01:00", busy)).toBe(true)
    expect(overlaps("2026-12-08T09:00:00+01:00", "2026-12-08T13:00:00+01:00", busy)).toBe(true)
  })
  it("lets back-to-back bookings through", () => {
    expect(overlaps("2026-12-08T12:00:00+01:00", "2026-12-08T13:00:00+01:00", busy)).toBe(false)
    expect(overlaps("2026-12-08T08:00:00+01:00", "2026-12-08T10:00:00+01:00", busy)).toBe(false)
  })
  it("compares instants, whatever the offset", () => {
    expect(overlaps("2026-12-08T10:30:00Z", "2026-12-08T11:00:00Z", busy)).toBe(true)
  })
})
