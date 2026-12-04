import { applicationFor, membershipTransfers } from "@/lib/membership-transfers"
import type { MoneriumOrder } from "@/lib/monerium"

const HUB = "0xhub"
const order = (memo: string, over: Partial<MoneriumOrder> = {}): MoneriumOrder =>
  ({
    id: `o-${memo}`,
    kind: "issue",
    profile: "p",
    address: HUB,
    chain: "gnosis",
    currency: "eur",
    amount: "150",
    counterpart: { identifier: { standard: "iban", iban: "BE00" }, details: { name: "Someone" } },
    memo,
    state: "processed",
    meta: { placedAt: "2026-11-24T18:00:00Z", processedAt: "2026-11-24T18:20:00Z", txHashes: [] },
    ...over,
  }) as MoneriumOrder

describe("membership transfers", () => {
  it("finds the application id in the transfer message", () => {
    const t = membershipTransfers([order("Membership 76Q6PK1T"), order("membership commonshub"), order("Rent")], new Set([HUB]))
    expect(t.map((x) => x.ref)).toEqual(["76Q6PK1T", "commonshub"])
    expect(t[0]).toMatchObject({ amount: 150, orderId: "o-Membership 76Q6PK1T" })
  })

  it("ignores money leaving, other accounts and unprocessed orders", () => {
    const hubs = new Set([HUB])
    expect(membershipTransfers([order("Membership 76Q6PK1T", { kind: "redeem" })], hubs)).toEqual([])
    expect(membershipTransfers([order("Membership 76Q6PK1T", { address: "0xother" })], hubs)).toEqual([])
    expect(membershipTransfers([order("Membership 76Q6PK1T", { state: "pending" })], hubs)).toEqual([])
  })

  it("matches an application exactly, or ignoring case when only one fits", () => {
    const apps = [{ id: "76Q6PK1T" }, { id: "aBcDeF12" }, { id: "abcdef12" }, { id: "xYz-9_00" }]
    expect(applicationFor("76Q6PK1T", apps)).toEqual({ id: "76Q6PK1T" })
    expect(applicationFor("76q6pk1t", apps)).toEqual({ id: "76Q6PK1T" })
    expect(applicationFor("XYZ-9_00", apps)).toEqual({ id: "xYz-9_00" })
    expect(applicationFor("ABCDEF12", apps)).toBeNull()
    expect(applicationFor("commonshub", apps)).toBeNull()
  })
})
