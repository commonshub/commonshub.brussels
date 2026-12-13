/**
 * @jest-environment node
 *
 * The T-shirt checkout prices the order from lib/tshirt.ts, never from what
 * the browser sends, and refuses colours, sizes and quantities we don't sell.
 * The Hub is emailed the order once, from the thank-you page.
 */
import { beforeEach, describe, expect, jest, test } from "@jest/globals"

const create = jest.fn(async (_params: Record<string, unknown>) => ({ url: "https://checkout.stripe.test/s" }))
jest.mock("stripe", () => jest.fn().mockImplementation(() => ({ checkout: { sessions: { create } } })))

process.env.STRIPE_SECRET_KEY = "sk_test_x"
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { POST } = require("@/app/api/tshirt/checkout/route") as typeof import("@/app/api/tshirt/checkout/route")
import { batchClosed, orderSummary, parseOrder } from "@/lib/tshirt"
import { notifyHubOnce, orderEmail, orderStands } from "@/lib/tshirt-order-email"

const post = (body: object) => POST(new Request("https://commonshub.brussels/api/tshirt/checkout", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
  create.mockClear()
})

describe("parseOrder", () => {
  test("merges the same colour and size, in the catalogue's order", () => {
    const lines = parseOrder([
      { colour: "Cream", size: "S", quantity: 1 },
      { colour: "Black", size: "M", quantity: 1 },
      { colour: "Black", size: "M", quantity: 2 },
    ])
    expect(orderSummary(lines)).toBe("3× Black M, 1× Cream S")
  })

  test("refuses what we don't sell", () => {
    expect(() => parseOrder([])).toThrow("Nothing selected")
    expect(() => parseOrder([{ colour: "Pink", size: "M", quantity: 1 }])).toThrow("Unknown colour")
    expect(() => parseOrder([{ colour: "Black", size: "", quantity: 1 }])).toThrow("Choose a size")
    expect(() => parseOrder([{ colour: "Black", size: "M", quantity: 0 }])).toThrow()
    expect(() => parseOrder([{ colour: "Black", size: "M", quantity: 1.5 }])).toThrow()
    expect(() => parseOrder([{ colour: "Black", size: "M", quantity: 6 }, { colour: "Black", size: "M", quantity: 5 }])).toThrow("At most 10")
  })

  test("the batch closes at the end of its day in Brussels", () => {
    expect(batchClosed(new Date("2026-12-16T22:30:00Z"))).toBe(false) // 23:30 in Brussels
    expect(batchClosed(new Date("2026-12-16T23:30:00Z"))).toBe(true)
  })
})

describe("T-shirt checkout", () => {
  test("one line per colour and size, at €35 each, whatever the browser says the price is", async () => {
    const res = await post({ items: [{ colour: "Black", size: "M", quantity: 2, price: 1 }, { colour: "Cream", size: "XL", quantity: 1 }], amount: 1 })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: "https://checkout.stripe.test/s" })
    const params = create.mock.calls[0][0] as any
    expect(params.mode).toBe("payment")
    expect(params.line_items).toHaveLength(2)
    expect(params.line_items[0]).toMatchObject({ quantity: 2, price_data: { currency: "eur", unit_amount: 3500, product_data: { name: "Commons Hub T-shirt: Black, M" } } })
    expect(params.line_items[1]).toMatchObject({ quantity: 1, price_data: { unit_amount: 3500, product_data: { name: "Commons Hub T-shirt: Cream, XL" } } })
    expect(params.billing_address_collection).toBe("required") // the address for the invoice
    expect(params.metadata).toMatchObject({ kind: "tshirt", order: "2× Black M, 1× Cream XL", shirts: "3" })
    expect(params.payment_intent_data.metadata).toEqual(params.metadata)
    expect(params.payment_intent_data.description).toBe("Commons Hub T-shirt (3)")
    expect(params.success_url).toBe("https://commonshub.brussels/tshirt/thanks?session_id={CHECKOUT_SESSION_ID}")
    expect(params.cancel_url).toBe("https://commonshub.brussels/tshirt")
  })

  test("a bad order is refused before Stripe", async () => {
    expect((await post({ items: [{ colour: "Black", size: "XXL", quantity: 1 }] })).status).toBe(400)
    expect((await post({ items: [{ colour: "Black", size: "M", quantity: 50 }] })).status).toBe(400)
    expect((await post({})).status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })
})

describe("the Hub's email", () => {
  const session = (over: Record<string, unknown> = {}) =>
    ({
      id: "cs_test_1",
      status: "complete",
      payment_status: "paid",
      amount_total: 10500,
      payment_intent: "pi_1",
      metadata: { kind: "tshirt", order: "2× Black M, 1× Cream XL", shirts: "3", batch: "2026-12-16" },
      customer_details: { name: "Alice", email: "alice@example.org", address: { line1: "Rue X 1", line2: null, postal_code: "1000", city: "Brussels", country: "BE" } },
      ...over,
    }) as any

  test("says what, for whom and where to send the invoice", () => {
    const { subject, text } = orderEmail(session())
    expect(subject).toBe("T-shirt pre-order: Alice, 3 shirt(s)")
    expect(text).toContain("Shirts: 2× Black M, 1× Cream XL")
    expect(text).toContain("Total: €105.00 (VAT included)")
    expect(text).toContain("Address: Rue X 1, 1000 Brussels, BE")
    expect(text).toContain("Stripe: pi_1")
  })

  test("a SEPA debit on its way stands; an open session or another kind doesn't", () => {
    expect(orderStands(session({ payment_status: "unpaid" }))).toBe(true)
    expect(orderStands(session({ status: "open" }))).toBe(false)
    expect(orderStands(session({ metadata: { kind: "fridge" } }))).toBe(false)
  })

  test("sent once: the session remembers", async () => {
    process.env.RESEND_API_KEY = "re_x"
    const fetchMock = jest.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }))
    global.fetch = fetchMock as unknown as typeof fetch
    const update = jest.fn(async (_id: string, _p: unknown) => ({}))
    const stripe = { checkout: { sessions: { update } } } as any

    await notifyHubOnce(stripe, session())
    expect(update).toHaveBeenCalledWith("cs_test_1", { metadata: expect.objectContaining({ kind: "tshirt", hubNotified: expect.any(String) }) })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.to).toEqual(["hello@commonshub.brussels"])
    expect(body.reply_to).toEqual(["alice@example.org"])

    await notifyHubOnce(stripe, session({ metadata: { kind: "tshirt", hubNotified: "2026-12-13T10:00:00Z" } }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    delete process.env.RESEND_API_KEY
  })
})
