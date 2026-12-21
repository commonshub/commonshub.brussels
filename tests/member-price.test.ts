jest.mock("@/lib/membership-standing", () => ({ membershipStanding: jest.fn(async () => ({ state: "none" })) }))
jest.mock("@/lib/membership", () => ({ memberIdForEmail: (e: string | null | undefined) => (e ? `h:${e.trim().toLowerCase()}` : null) }))

import { orgKey, orgPaysMemberPrice, personPaysMemberPrice } from "@/lib/member-price"
import type { Member } from "@/types/members"

const m = (over: Partial<Member> & { accounts?: Record<string, unknown> }): Member => ({ status: "active", ...over }) as unknown as Member
const members = [
  m({ organizationName: "Steward-Owned asbl", accounts: { emailHash: "h:hello@steward-owned.be", contactEmailHashes: ["h:ann@steward-owned.be"] } }),
  m({ accounts: { emailHash: "h:bob@example.org" } }),
  m({ status: "lapsed", organizationName: "Old Org", accounts: { emailHash: "h:old@example.org" } }),
]

describe("the member price", () => {
  it("is for a member, or a member organisation's contact, by email", async () => {
    expect(await personPaysMemberPrice("Bob@example.org", members)).toBe(true)
    expect(await personPaysMemberPrice("ann@steward-owned.be", members)).toBe(true)
    expect(await personPaysMemberPrice("old@example.org", members)).toBe(false)
    expect(await personPaysMemberPrice("carl@example.org", members)).toBe(false)
  })

  it("is for a booking invoiced to a current member organisation, by name or email", () => {
    expect(orgKey("Steward-Owned ASBL.")).toBe("steward owned")
    expect(orgPaysMemberPrice({ name: "Steward Owned", email: null }, members)).toBe(true)
    expect(orgPaysMemberPrice({ name: "Something else", email: "hello@steward-owned.be" }, members)).toBe(true)
    expect(orgPaysMemberPrice({ name: "Old Org vzw" }, members)).toBe(false)
    expect(orgPaysMemberPrice({ name: "" }, members)).toBe(false)
    expect(orgPaysMemberPrice(undefined, members)).toBe(false)
  })
})
