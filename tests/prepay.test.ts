import type Stripe from "stripe"

jest.mock("@/lib/email-address", () => ({ fromSite: () => "Commons Hub <hello@commonshub.brussels>" }))

import { checkoutParams, cleanCredit, discountFor, hubEmail, PREPAY, prepayPaid, prepayQuote, transferMessage } from "@/lib/prepay"

const session = (over: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: "cs_test_abc",
    status: "complete",
    payment_status: "paid",
    amount_total: 90000,
    payment_intent: "pi_1",
    metadata: { kind: PREPAY.kind, credit: "1000", discount: "0.1" },
    customer_details: { name: "Ada's Lab", email: "ada@example.org", tax_ids: [{ type: "eu_vat", value: "BE0123456789" }] },
    ...over,
  }) as unknown as Stripe.Checkout.Session

describe("prepaid room credit", () => {
  it("gives a bigger discount for a bigger amount", () => {
    expect(PREPAY.presets).toEqual([500, 1000, 2500, 5000])
    expect(prepayQuote(500)).toEqual({ credit: 500, discount: 0.05, price: 475, saved: 25 })
    expect(prepayQuote(1000)).toEqual({ credit: 1000, discount: 0.1, price: 900, saved: 100 })
    expect(prepayQuote(2500)).toEqual({ credit: 2500, discount: 0.15, price: 2125, saved: 375 })
    expect(prepayQuote(5000)).toEqual({ credit: 5000, discount: 0.2, price: 4000, saved: 1000 })
    expect(discountFor(999)).toBe(0.05)
    expect(discountFor(4999)).toBe(0.15)
    expect(discountFor(12000)).toBe(0.2)
    // Price and saving always add up to the credit, to the cent.
    for (const c of [501, 777, 1333, 2999, 4321, 9999]) {
      const q = prepayQuote(c)
      expect(Math.round((q.price + q.saved) * 100)).toBe(c * 100)
    }
  })

  it("takes any whole amount from the minimum, from a link or a form", () => {
    expect(cleanCredit("1500")).toBe(1500)
    expect(cleanCredit("€1,500")).toBe(1500)
    expect(cleanCredit(499)).toBeNull()
    expect(cleanCredit("1000.5")).toBeNull()
    expect(cleanCredit("50001")).toBeNull()
    expect(cleanCredit("abc")).toBeNull()
    expect(cleanCredit(undefined)).toBeNull()
    expect(transferMessage(2500)).toBe("Room credit 2027 2500")
  })

  it("charges the discounted price by card, without VAT", () => {
    const p = checkoutParams({ origin: "https://commonshub.brussels", credit: 2500, discordId: "42" })
    expect(p.mode).toBe("payment")
    expect(p.line_items?.[0].price_data?.unit_amount).toBe(212500)
    expect(p.line_items?.[0].price_data?.tax_behavior).toBeUndefined()
    expect(p.automatic_tax).toBeUndefined()
    expect(p.metadata).toEqual({ kind: "room-credit-2027", credit: "2500", discount: "0.15", discordId: "42" })
    expect(p.payment_intent_data?.metadata).toEqual(p.metadata)
    expect(p.tax_id_collection).toEqual({ enabled: true })
    expect(p.success_url).toBe("https://commonshub.brussels/prepay/thanks?session_id={CHECKOUT_SESSION_ID}")
    expect(p.cancel_url).toBe("https://commonshub.brussels/prepay?credit=2500")
    expect(checkoutParams({ origin: "http://localhost:3000", credit: 777 }).line_items?.[0].price_data?.unit_amount).toBe(73815)
  })

  it("tells the Hub what to record", () => {
    expect(prepayPaid(session())).toBe(true)
    expect(prepayPaid(session({ payment_status: "unpaid" }))).toBe(true)
    expect(prepayPaid(session({ status: "open" }))).toBe(false)
    expect(prepayPaid(session({ metadata: { kind: "membership-10y" } }))).toBe(false)
    const { subject, text } = hubEmail(session())
    expect(subject).toBe("Room credit 2027: €1,000 for Ada's Lab")
    expect(text).toContain("Name: Ada's Lab")
    expect(text).toContain("VAT number: BE0123456789")
    expect(text).toContain("Credit: €1,000 (10% off)")
    expect(text).toContain("Paid: €900.00, no VAT")
    expect(text).not.toContain("Discord")
    expect(text).not.toMatch(/\n\n\n/)
  })
})
