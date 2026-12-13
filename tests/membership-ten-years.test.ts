import type Stripe from "stripe"

jest.mock("@/lib/email-address", () => ({ fromSite: () => "Commons Hub <hello@commonshub.brussels>" }))

import { buildAcceptedEmail, TEN_YEARS_PRICES, TEN_YEARS_RANGE, tenYearsPayUrl, type Application } from "@/lib/membership-application"
import { checkoutParams, cleanRef, hubEmail, notifyHubOnce, perMonth, TEN_YEARS, tenYearsPaid, tenYearsPrice, tenYearsUntil, transferMessage } from "@/lib/membership-ten-years"
import { membershipTransfers } from "@/lib/membership-transfers"

const session = (over: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: "cs_test_abc",
    status: "complete",
    payment_status: "paid",
    amount_total: 100000,
    payment_intent: "pi_1",
    metadata: { kind: TEN_YEARS.kind, years: "10", level: "Regular", application: "app-123456" },
    customer_details: { name: "Ada", email: "ada@example.org" },
    ...over,
  }) as unknown as Stripe.Checkout.Session

describe("ten-year membership", () => {
  it("comes at the monthly levels times a hundred, and runs ten years", () => {
    expect(TEN_YEARS_PRICES).toEqual([
      { amount: 1000, label: "Solidarity" },
      { amount: 1500, label: "Regular" },
      { amount: 2000, label: "Support" },
    ])
    expect(TEN_YEARS_RANGE).toBe("€1,000, €1,500 or €2,000")
    expect(perMonth(1000)).toBe(8)
    expect(perMonth(2000)).toBe(17)
    expect(tenYearsPrice("2000").amount).toBe(2000)
    expect(tenYearsPrice("999").amount).toBe(1500)
    expect(tenYearsPrice(undefined).amount).toBe(1500)
    expect(tenYearsPayUrl(1000, "app-123456")).toBe("https://commonshub.brussels/membership/ten-years?amount=1000&ref=app-123456")
    expect(tenYearsPayUrl(42)).toBe("https://commonshub.brussels/membership/ten-years")
    expect(tenYearsUntil(new Date("2026-12-13T10:00:00Z"))).toBe("13 December 2036")
  })

  it("ties a card payment to the accepted application, so the membership webhook onboards them", () => {
    const p = checkoutParams({ origin: "https://commonshub.brussels", amount: 2000, ref: "app-123456", discordId: "42" })
    expect(p.mode).toBe("payment")
    expect(p.line_items?.[0].price_data?.unit_amount).toBe(200000)
    expect(p.client_reference_id).toBe("application_app-123456")
    expect(p.metadata).toEqual({ kind: "membership-10y", years: "10", level: "Support", application: "app-123456", discordId: "42" })
    expect(p.payment_intent_data?.metadata).toEqual(p.metadata)
    expect(p.success_url).toBe("https://commonshub.brussels/membership/ten-years/thanks?session_id={CHECKOUT_SESSION_ID}")
    expect(p.cancel_url).toBe("https://commonshub.brussels/membership/ten-years?amount=2000&ref=app-123456")
    // An amount that isn't one of the three is charged at the regular one.
    const anon = checkoutParams({ origin: "http://localhost:3000", amount: 1, ref: null })
    expect(anon.line_items?.[0].price_data?.unit_amount).toBe(150000)
    expect(anon.client_reference_id).toBeUndefined()
    expect(anon.metadata).toEqual({ kind: "membership-10y", years: "10", level: "Regular" })
  })

  it("accepts only application ids from links", () => {
    expect(cleanRef("app-123456")).toBe("app-123456")
    expect(cleanRef("a b")).toBeNull()
    expect(cleanRef("<script>")).toBeNull()
    expect(cleanRef(undefined)).toBeNull()
  })

  it("matches a transfer with the application's id, and never one without", () => {
    const order = (memo: string) => ({ id: "o1", kind: "issue", state: "processed", currency: "eur", address: "0xhub", amount: "1000", memo, meta: { processedAt: "2026-12-14T09:00:00Z" } })
    const hub = new Set(["0xhub"])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(membershipTransfers([order(transferMessage("app-123456"))] as any, hub).map((t) => t.ref)).toEqual(["app-123456"])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(membershipTransfers([order(transferMessage(null))] as any, hub)).toEqual([])
  })

  it("only counts completed ten-year checkouts", () => {
    expect(tenYearsPaid(session())).toBe(true)
    expect(tenYearsPaid(session({ payment_status: "unpaid" }))).toBe(true)
    expect(tenYearsPaid(session({ status: "open" }))).toBe(false)
    expect(tenYearsPaid(session({ metadata: { kind: "tshirt" } }))).toBe(false)
  })

  it("tells the Hub what to do", () => {
    const { subject, text } = hubEmail(session(), new Date("2026-12-13T10:00:00Z"))
    expect(subject).toBe("Ten-year membership: Ada")
    expect(text).toContain("Member until: 13 December 2036")
    expect(text).toContain("Paid: €1000.00 (regular)")
    expect(text).toContain("Application: app-123456")
    expect(text).toContain("cancel any monthly or yearly subscription")
    expect(text).not.toMatch(/\n\n\n/)
  })

  it("emails the Hub once", async () => {
    process.env.RESEND_API_KEY = "re_test"
    const fetchMock = jest.fn().mockResolvedValue({ ok: true })
    global.fetch = fetchMock as unknown as typeof fetch
    const update = jest.fn().mockResolvedValue({})
    const stripe = { checkout: { sessions: { update } } } as unknown as Stripe
    await notifyHubOnce(stripe, session())
    expect(update).toHaveBeenCalledWith("cs_test_abc", { metadata: expect.objectContaining({ hubNotified: expect.any(String) }) })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await notifyHubOnce(stripe, session({ metadata: { kind: TEN_YEARS.kind, hubNotified: "x" } }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("is offered in an individual's acceptance email, with their application id", () => {
    const a = { id: "app-123456", type: "individual", name: "Ada Lovelace", email: "ada@example.org", needs: [], status: "approved", submittedAt: "2026-12-01T00:00:00Z", monthly: 15 } as Application
    const { text } = buildAcceptedEmail(a, [{ name: "Bo" }], "https://pay")
    for (const amount of [1000, 1500, 2000]) expect(text).toContain(`https://commonshub.brussels/membership/ten-years?amount=${amount}&ref=app-123456`)
    const org = buildAcceptedEmail({ ...a, type: "organisation" }, [{ name: "Bo" }], "https://pay")
    expect(org.text).not.toContain("ten-years")
  })
})
