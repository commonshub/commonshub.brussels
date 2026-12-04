import { buildPaymentReminderEmail, emailTimeline, paymentReminderMessage, withEmail, type Application } from "@/lib/membership-application"

const base: Application = { id: "76Q6PK1T", submittedAt: "2026-11-01T10:00:00Z", type: "individual", name: "Ana Example", email: "ana@example.org", needs: [], status: "pending", source: "form" }

describe("email timeline", () => {
  it("knows the older emails from the application's dates", () => {
    const a: Application = { ...base, status: "approved", approvedAt: "2026-11-05T10:00:00Z", remindedAt: "2026-11-20T10:00:00Z" }
    expect(emailTimeline(a).map((e) => e.kind)).toEqual(["received", "accepted", "payment-reminder"])
  })

  it("has no acceptance email for someone who paid before being accepted, and a welcome once a member", () => {
    const a: Application = { ...base, status: "member", paidAt: "2026-11-03T10:00:00Z", approvedAt: "2026-11-05T10:00:00Z" }
    expect(emailTimeline(a).map((e) => e.kind)).toEqual(["received", "welcome"])
  })

  it("lists every logged email, each reminder with who sent it, and doesn't repeat them", () => {
    let a: Application = { ...base, status: "approved", approvedAt: "2026-11-05T10:00:00Z" }
    a = withEmail(a, "accepted", undefined, "2026-11-05T10:00:01Z")
    a = withEmail(a, "payment-reminder", "Xavier", "2026-11-20T10:00:00Z")
    a = { ...withEmail(a, "payment-reminder", "Leen", "2026-12-01T10:00:00Z"), remindedAt: "2026-12-01T10:00:00Z" }
    const t = emailTimeline(a)
    expect(t.map((e) => `${e.kind}${e.by ? `:${e.by}` : ""}`)).toEqual(["received", "accepted", "payment-reminder:Xavier", "payment-reminder:Leen"])
  })

  it("has nothing for someone who paid without applying, until the welcome", () => {
    expect(emailTimeline({ ...base, source: "payment", status: "approved", approvedAt: base.submittedAt })).toEqual([])
  })
})

describe("payment reminder", () => {
  const a: Application = { ...base, status: "approved", approvedAt: "2026-11-05T10:00:00Z" }
  it("uses our message by default", () => {
    const e = buildPaymentReminderEmail(a, [{ name: "Leen" }])
    expect(e.text).toContain(paymentReminderMessage(a, [{ name: "Leen" }]))
    expect(e.text).toContain("Hi Ana,")
  })
  it("is only a steward's message, a paragraph per blank line, escaped, then the button", () => {
    const e = buildPaymentReminderEmail(a, [], "First <b>para</b>.\n\nSecond para.")
    expect(e.html).toContain("First &lt;b&gt;para&lt;/b&gt;.</p>")
    expect(e.html).toContain(">Second para.</p>")
    expect(e.text).not.toContain("couldn't find your membership payment.")
    expect(e.text).not.toContain("Hi Ana")
    expect(e.html.indexOf("Second para.")).toBeLessThan(e.html.indexOf(">Pay my membership</a>"))
  })
})

describe("members overview in the reminder", () => {
  const { memberOverview, groupLine } = jest.requireActual("@/lib/member-overview") as typeof import("@/lib/member-overview")
  const m = (amount: number, interval: "month" | "year", status = "active", isOrganization = false) =>
    ({ amount: { value: amount, decimals: 2, currency: "EUR" }, interval, status, isOrganization }) as never
  const overview = memberOverview([m(10, "month"), m(10, "month", "grace"), m(15, "month"), m(99.96, "year"), m(200.04, "year", "active", true), m(10, "month", "lapsed")])

  it("counts who pays what, people first, rounded to whole euros", () => {
    expect(overview.total).toBe(5)
    expect(overview.groups.map(groupLine)).toEqual(["2 people pay €10 a month", "1 person pays €15 a month", "1 person pays €100 a year", "1 organisation pays €200 a year"])
  })

  it("puts them in the message, above the button, which says Pay my membership", () => {
    const e = buildPaymentReminderEmail({ ...base, status: "approved", monthly: 15 }, [], undefined, overview)
    expect(e.text).toContain("Join the 4 individual members and 1 organisation who are already part of the community.")
    expect(e.text).not.toContain("€10 a month")
    expect(e.html).toContain(">Pay my membership</a>")
  })
})
