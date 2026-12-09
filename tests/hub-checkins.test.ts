/** Check-ins signed on devices, encrypted to the site: counted only from a key the site vouches for (or its own). */
const SITE = "5".repeat(64)
const TABLET = "a".repeat(64)
const STRANGER = "c".repeat(64)
let relay: Array<{ id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string }> = []

jest.mock("nostr-tools/nip44", () => ({
  getConversationKey: (_sk: Uint8Array, pub: string) => pub,
  // "encrypted" to a key: readable only with that key (enough to show who can read what here).
  decrypt: (content: string, key: string) => {
    const { to, body } = JSON.parse(content)
    if (to !== key) throw new Error("not for this key")
    return body
  },
}))
jest.mock("@/lib/nostr-server", () => ({
  siteIdentity: () => ({ pubkey: SITE, secretKey: new Uint8Array(32), npub: "" }),
  queryRelays: async (f: { "#t": string[] }) => relay.filter((e) => e.tags.some((t) => t[0] === "t" && f["#t"].includes(t[1]))),
}))
jest.mock("@/lib/nostr-trust", () => ({ trustedKeys: async () => new Set([TABLET]) }))

import { checkInsOn, checkOutsOn } from "@/lib/hub-checkins"

let n = 0
const ev = (pubkey: string, t: string, at: number, body: unknown) => ({ id: String(++n), pubkey, created_at: at, kind: 30078, tags: [["t", t]], content: JSON.stringify({ to: pubkey, body: JSON.stringify(body) }) })

test("the tablet's check-ins count, a stranger's don't; back after checking out", async () => {
  const day = "2026-12-09"
  relay = [
    ev(TABLET, `hub-checkin:${day}`, 100, { key: "guest:leo", name: "Leo", at: 100_000 }),
    ev(STRANGER, `hub-checkin:${day}`, 101, { key: "guest:mallory", name: "Mallory", at: 101_000 }),
    ev(SITE, `hub-checkin:${day}`, 90, { key: "discord:111111", name: "Ana", discordId: "111111", at: 90_000 }),
    ev(TABLET, `hub-checkout:${day}`, 200, { key: "guest:leo", at: 200_000 }),
    ev(TABLET, `hub-checkin:${day}`, 300, { key: "guest:leo", name: "Leo", at: 300_000 }),
  ]
  const ins = await checkInsOn(day)
  expect(ins.map((c) => c.name)).toEqual(["Ana", "Leo"])
  expect(ins[1]).toMatchObject({ at: 100_000, lastAt: 300_000 })
  expect((await checkOutsOn(day)).get("guest:leo")).toBe(200_000)
})
