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
  it("uses a steward's message, a paragraph per blank line, escaped", () => {
    const e = buildPaymentReminderEmail(a, [], "First <b>para</b>.\n\nSecond para.")
    expect(e.html).toContain("First &lt;b&gt;para&lt;/b&gt;.</p>")
    expect(e.html).toContain(">Second para.</p>")
    expect(e.text).not.toContain("couldn't find your membership payment.")
  })
})
