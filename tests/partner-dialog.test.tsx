/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from "@testing-library/react"

import { PartnerDialog } from "@/components/booking/partner-dialog"

const posts: Array<{ action: string; body: Record<string, unknown> }> = []
beforeEach(() => {
  posts.length = 0
  jest.useFakeTimers()
  global.fetch = jest.fn(async (url: string, init?: { body?: string }) => {
    const action = url.split("/").pop()!
    const body = JSON.parse(init?.body ?? "{}")
    posts.push({ action, body })
    const answer =
      action === "companies"
        ? { ok: true, companies: [{ id: 50, name: "Big Coop", vat: "BE0999999999" }] }
        : action === "vat"
          ? { ok: true, result: { valid: true, name: "NEW ASBL", address: { street: "Rue D 4", zip: "1060", city: "Saint-Gilles", country: "BE" } } }
          : { ok: true, org: { id: 50, name: "Big Coop", vat: "BE0999999999", email: null, address: { street: "", zip: "", city: "", country: "BE" }, billing: null, person: { id: 51, name: "Alice", email: "alice@bigcoop.example" } } }
    return { ok: true, json: async () => answer } as Response
  }) as unknown as typeof fetch
})
afterEach(() => jest.useRealTimers())

const flush = async (ms = 500) => {
  await act(async () => {
    jest.advanceTimersByTime(ms)
  })
  await act(async () => {})
}

test("an organisation in our books: found as you type, picked, no VAT asked; saved as its contact", async () => {
  const saved = jest.fn()
  const close = jest.fn()
  render(<PartnerDialog open onOpenChange={close} onSaved={saved} />)
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Alice" } })
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "alice@bigcoop.example" } })
  fireEvent.change(screen.getByLabelText("Organisation (optional)"), { target: { value: "big" } })
  await flush()
  expect(posts.find((p) => p.action === "companies")?.body).toEqual({ q: "big" })
  fireEvent.click(screen.getByText("Big Coop"))
  expect(screen.queryByLabelText("Its VAT number")).toBeNull()
  expect(screen.getByText(/in our books/)).toBeTruthy()
  fireEvent.click(screen.getByText("Add"))
  await flush(0)
  expect(posts.find((p) => p.action === "partner")?.body).toEqual({ name: "Alice", email: "alice@bigcoop.example", orgId: "50" })
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 50, person: expect.objectContaining({ name: "Alice" }) }))
  expect(close).toHaveBeenCalledWith(false)
})

test("a new organisation: its VAT number is required, VIES fills in the address", async () => {
  render(<PartnerDialog open onOpenChange={() => {}} onSaved={() => {}} />)
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bob" } })
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "bob@new.example" } })
  fireEvent.change(screen.getByLabelText("Organisation (optional)"), { target: { value: "New ASBL" } })
  await flush()
  fireEvent.click(screen.getByText("Add"))
  expect(screen.getByText(/VAT number \(e\.g\./)).toBeTruthy()
  expect(posts.some((p) => p.action === "partner")).toBe(false)
  fireEvent.change(screen.getByLabelText("Its VAT number"), { target: { value: "be0111222333" } })
  await flush()
  expect(screen.getByText(/Registered as NEW ASBL: Rue D 4, 1060 Saint-Gilles/)).toBeTruthy()
  fireEvent.click(screen.getByText("Add"))
  await flush(0)
  expect(posts.find((p) => p.action === "partner")?.body).toMatchObject({ name: "Bob", orgName: "New ASBL", vat: "BE0111222333", street: "Rue D 4", zip: "1060", city: "Saint-Gilles", country: "BE" })
})

test("no organisation: just a name and email", async () => {
  render(<PartnerDialog open onOpenChange={() => {}} onSaved={() => {}} />)
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dana" } })
  fireEvent.click(screen.getByText("Add"))
  expect(screen.getByText(/Give their email/)).toBeTruthy()
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "dana@example.org" } })
  fireEvent.click(screen.getByText("Add"))
  await flush(0)
  expect(posts.find((p) => p.action === "partner")?.body).toEqual({ name: "Dana", email: "dana@example.org" })
})
