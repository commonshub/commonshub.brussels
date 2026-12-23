/**
 * @jest-environment jsdom
 *
 * The hub app signs on the device and shows it at once: the relays (faked here) answer later, or never.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react"

const DEVICE = "d".repeat(64)
const SITE = "5".repeat(64)
let n = 0

jest.mock("@/components/nostr-provider", () => ({ loadKeys: () => new Uint8Array(32) }))
jest.mock("nostr-tools/pure", () => ({
  getPublicKey: () => "d".repeat(64),
  finalizeEvent: (t: object) => ({ ...t, pubkey: "d".repeat(64), id: (++n).toString(16).padStart(64, "0"), sig: "s" }),
}))
jest.mock("nostr-tools/nip44", () => ({ getConversationKey: (_sk: Uint8Array, pub: string) => pub, encrypt: (text: string, key: string) => `enc(${key.slice(0, 4)}):${text}` }))
jest.mock("nostr-tools/pool", () => ({ SimplePool: class {} }))
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }), usePathname: () => "/today", useSearchParams: () => new URLSearchParams() }))

import { HubHome } from "@/components/hub/hub-home"
import { HubStore, _setHubStore } from "@/components/hub/hub-store"
import { TASKLIST_ID, type SignedEvent } from "@/lib/hub-events"
import type { HubToday } from "@/lib/hub-types"

/** Relays that take their time (or never answer): the screen mustn't wait for them. */
const published: Array<{ relays: string[]; event: SignedEvent; answer: (ok: boolean) => void }> = []
const pool = {
  publish: (relays: string[], event: SignedEvent) => [new Promise((ok, no) => published.push({ relays, event, answer: (yes) => (yes ? ok("ok") : no(new Error("refused"))) }))],
  subscribeMany: (_r: string[], _f: unknown, h: { oneose?: () => void }) => (h.oneose?.(), { close: () => {} }),
}

// Today, as the client sees it (its local events are dated by the real clock).
const now = Date.now()
const DAY = new Date(now).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" })
const TASK = "a".repeat(64)
const taskEvent: SignedEvent = { id: TASK, pubkey: "e".repeat(64), created_at: Math.floor(Date.now() / 1000) - 3600, kind: 2100, content: "Water the plants", tags: [["t", TASKLIST_ID], ["name", "Bob"]], sig: "" }
const today = (over: Partial<HubToday> = {}): HubToday => ({
  day: DAY,
  now,
  startShift: { day: DAY, start: 9, hours: 4 },
  trusted: true,
  me: { discordId: "111111", name: "Leen", avatar: null },
  visitors: [{ key: "discord:2", name: "Bob", discordId: "2", avatar: null, arrivedAt: now - 60_000 } as HubToday["visitors"][number]],
  peopleCount: 1,
  events: [],
  shifts: [],
  gaps: [],
  todos: [{ id: TASK, title: "Water the plants", createdAt: now - 3600_000, comments: [], done: false, doneBy: [] }],
  doneToday: [],
  trustedKeys: [],
  sitePubkey: SITE,
  tasklistUrl: "https://tasklist.sh/#x",
  introductionsUrl: "",
  rewardPerHour: 0,
  welcomeMinutes: 0,
  ...over,
})

let fetches: Array<{ url: string; body?: string }> = []
beforeEach(() => {
  published.length = 0
  fetches = []
  window.localStorage.clear()
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    fetches.push({ url, body: init?.body as string | undefined })
    if (url === "/api/tablet/key") return Promise.resolve({ ok: true, json: async () => ({ ok: true }) } as Response)
    return new Promise(() => {})
  }) as unknown as typeof fetch
  const store = new HubStore({ sk: new Uint8Array(32), pool: pool as never })
  store.receive([taskEvent])
  store.start()
  _setHubStore(store)
})
afterEach(() => _setHubStore(null))

const kinds = () => published.map((p) => p.event.kind)

test("a new todo shows the moment you tap Add to the list, signed here, sent to the list's relays", () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.change(screen.getByLabelText("Add a todo"), { target: { value: "Buy coffee" } })
  fireEvent.click(screen.getByRole("button", { name: "Add" }))
  fireEvent.click(screen.getByRole("button", { name: "Add to the list" }))
  expect(screen.getByText("Buy coffee")).toBeTruthy()
  expect(published).toHaveLength(1)
  expect(published[0].event).toMatchObject({ kind: 2100, pubkey: DEVICE, content: "Buy coffee" })
  expect(published[0].event.tags).toEqual(expect.arrayContaining([["t", TASKLIST_ID], ["name", "Leen"], ["discord", "111111"]]))
})

test("done at once on /today, then: with someone? (one done each, each name)", async () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as done" }))
  expect(screen.queryByRole("button", { name: "Mark “Water the plants” as done" })).toBeNull()
  expect(screen.getByText(/1 thing done today/)).toBeTruthy()
  // Still on the list, ticked.
  expect(screen.getByRole("button", { name: "Mark “Water the plants” as not done" })).toBeTruthy()
  expect(screen.getByText("Done by Leen")).toBeTruthy()
  // The site is told, so #contributions says so once the time to undo has passed.
  expect(JSON.parse(fetches.find((f) => f.url === "/api/hub/action")!.body!)).toEqual({ type: "todos", done: [published[0].event.id] })
  expect(published[0].event.tags).toEqual(expect.arrayContaining([["e", TASK], ["action", "done"], ["name", "Leen"]]))

  fireEvent.click(within(screen.getAllByRole("status").find((s) => s.textContent?.includes("Done"))!).getByRole("button", { name: "With someone?" }))
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Bob/ }))
  fireEvent.click(screen.getByRole("button", { name: "Done with Bob" }))
  // Bob's done, not Leen's again.
  expect(published).toHaveLength(2)
  expect(published[1].event.tags).toEqual(expect.arrayContaining([["action", "done"], ["name", "Bob"]]))
  expect(screen.getByText(/by Leen and Bob/)).toBeTruthy()
  await act(async () => published.forEach((p) => p.answer(true)))
})

test("checking in: encrypted to the site, on the community relays, and you're in the space at once", () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByText("Check in"))
  expect(kinds()).toEqual([30078])
  const e = published[0].event
  expect(e.content.startsWith(`enc(${SITE.slice(0, 4)}):`)).toBe(true)
  expect(e.content).toContain('"name":"Leen"')
  expect(e.tags).toContainEqual(["t", `hub-checkin:${DAY}`])
  expect(published[0].relays.some((r) => r.includes("commonshub"))).toBe(true)
  expect(screen.getByText("Check someone in")).toBeTruthy()
  expect(screen.queryByText("Check in")).toBeNull()
})

test("offline (no relay takes it): kept on the device, tried again, and says so", async () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as done" }))
  await act(async () => published[0].answer(false))
  expect(screen.getByText(/Syncing 1 change/)).toBeTruthy()
  expect(JSON.parse(window.localStorage.getItem("hub_outbox_v1")!)).toHaveLength(1)
  // Still done on the screen.
  expect(screen.queryByRole("button", { name: "Mark “Water the plants” as done" })).toBeNull()
})

test("on /today: Check in until you're in, then Check someone in (never both)", () => {
  const { unmount } = render(<HubHome initial={today()} mode="me" embedded />)
  expect(screen.getByText("Check in")).toBeTruthy()
  expect(screen.queryByText("Check someone in")).toBeNull()
  unmount()
  const leen = { key: "discord:111111", name: "Leen", discordId: "111111", avatar: null, arrivedAt: now - 30_000 } as HubToday["visitors"][number]
  render(<HubHome initial={today({ visitors: [...today().visitors, leen], peopleCount: 2 })} mode="me" embedded />)
  expect(screen.queryByText("Check in")).toBeNull()
  expect(screen.getByText("Check someone in")).toBeTruthy()
})

test("the paired tablet asks the site to vouch for its own key (only the public key leaves it)", async () => {
  await act(async () => {
    render(<HubHome initial={today({ me: undefined })} mode="tablet" />)
  })
  const call = fetches.find((f) => f.url === "/api/tablet/key")
  expect(JSON.parse(call!.body!)).toEqual({ pubkey: DEVICE })
})

const claimed = (name: string, discord?: string): SignedEvent => ({ id: "c".repeat(64), pubkey: "e".repeat(64), created_at: Math.floor(now / 1000) - 1800, kind: 2101, content: "", tags: [["e", TASK], ["action", "claim"], ["t", TASKLIST_ID], ["name", name], ...(discord ? [["discord", discord]] : [])], sig: "" })
const actions = () => published.filter((p) => p.event.kind === 2101).map((p) => p.event.tags.filter((t) => ["action", "name"].includes(t[0])).map((t) => t[1]))
const withClaim = (e: SignedEvent) => {
  const store = new HubStore({ sk: new Uint8Array(32), pool: pool as never })
  store.receive([taskEvent, e])
  store.start()
  _setHubStore(store)
}

test("done by mistake: undo, and it is open again", () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as done" }))
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as not done" }))
  expect(actions()).toEqual([["done", "Leen"], ["undone", "Leen"]])
  expect(screen.getByRole("button", { name: "Mark “Water the plants” as done" })).toBeTruthy()
  expect(screen.queryByText(/done today/)).toBeNull()
})

test("I'll do it, then undo: anyone can take it", () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "I'll do it" }))
  expect(screen.getByText("You're on it")).toBeTruthy()
  fireEvent.click(within(screen.getByText("You're on it").closest("li")!).getByRole("button", { name: "Undo" }))
  expect(actions()).toEqual([["claim", "Leen"], ["unclaim", "Leen"]])
  expect(screen.getByRole("button", { name: "I'll do it" })).toBeTruthy()
})

test("someone else is on it: take over, and undo gives it back to them", () => {
  withClaim(claimed("Bob", "222222"))
  render(<HubHome initial={today()} mode="me" embedded />)
  expect(screen.getByText("Bob is on it")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Take over" }))
  expect(screen.getByText("You're on it")).toBeTruthy()
  fireEvent.click(within(screen.getAllByRole("status").find((s) => s.textContent?.includes("yours"))!).getByRole("button", { name: "Undo" }))
  expect(screen.getByText("Bob is on it")).toBeTruthy()
  expect(actions()).toEqual([["claim", "Leen"], ["claim", "Bob"]])
})

test("on the tablet: whoever is on it can be taken off, or taken over from", () => {
  withClaim(claimed("Bob", "222222"))
  render(<HubHome initial={today({ me: undefined })} mode="tablet" />)
  expect(screen.getAllByRole("button", { name: "Take over" }).length).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole("button", { name: "Undo: Bob isn't on “Water the plants”" }))
  expect(actions()).toEqual([["unclaim", "Someone at the hub"]])
  expect(screen.queryByText("Bob is on it")).toBeNull()
})

test("what this device missed comes back: the site's whole list is read again, not only what's newer", async () => {
  const missed = claimed("Bob", "222222")
  const asked: unknown[] = []
  ;(global.fetch as jest.Mock).mockImplementation((url: string) => (url === "/api/hub/events" ? Promise.resolve({ ok: true, json: async () => ({ events: [taskEvent, missed] }) }) : new Promise(() => {})))
  const store = new HubStore({ sk: new Uint8Array(32), pool: { ...pool, subscribeMany: (_r: string[], f: unknown) => (asked.push(f), { close: () => {} }) } as never })
  // Kept here: something newer than what was missed.
  store.receive([taskEvent, { ...taskEvent, id: "f".repeat(64), content: "Newer", created_at: Math.floor(now / 1000) }])
  await act(async () => store.start())
  _setHubStore(store)
  expect(store.snapshot().tasks.map((e) => e.id)).toContain(missed.id)
  expect(JSON.stringify(asked)).not.toContain("since")
})
