/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react"

import { HubHome } from "@/components/hub/hub-home"
import type { HubToday } from "@/lib/hub-types"

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }), usePathname: () => "/today", useSearchParams: () => new URLSearchParams() }))

const now = Date.UTC(2026, 11, 8, 10)
const today = (over: Partial<HubToday> = {}): HubToday => ({
  day: "2026-12-08",
  now,
  startShift: { day: "2026-12-08", start: 9, hours: 4 },
  trusted: false,
  me: { discordId: "1", name: "Leen", avatar: null },
  visitors: [{ key: "k2", name: "Bob", discordId: "2", avatar: null, arrivedAt: now - 60_000 } as HubToday["visitors"][number]],
  peopleCount: 1,
  events: [],
  shifts: [],
  gaps: [],
  todos: [{ id: "a".repeat(64), title: "Water the plants", createdAt: now - 3600_000, comments: [], done: false, doneBy: [] }],
  myTaskKey: "mykey",
  doneToday: [],
  tasklistUrl: "https://tasklist.sh/#x",
  introductionsUrl: "",
  rewardPerHour: 0,
  welcomeMinutes: 0,
  ...over,
})

/** The server takes its time: the screen mustn't wait for it. */
const posts: Array<{ body: Record<string, unknown>; answer: (v: unknown) => void }> = []
beforeEach(() => {
  posts.length = 0
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    if (url === "/api/hub/action") return new Promise((answer) => posts.push({ body: JSON.parse(String(init?.body)), answer: (v) => answer({ ok: !(v as { error?: string }).error, json: async () => v } as Response) }))
    return new Promise(() => {})
  }) as unknown as typeof fetch
})

test("a new todo shows the moment you tap Add to the list", () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.change(screen.getByLabelText("Add a todo"), { target: { value: "Buy coffee" } })
  fireEvent.click(screen.getByRole("button", { name: "Add" }))
  fireEvent.click(screen.getByRole("button", { name: "Add to the list" }))
  expect(screen.getByText("Buy coffee")).toBeTruthy()
  expect(posts).toHaveLength(1)
  expect(posts[0].body).toMatchObject({ type: "add", title: "Buy coffee" })
})

test("done at once on /today, then: with someone?", async () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as done" }))
  // Gone from the list straight away, in the done today line.
  expect(screen.queryByRole("button", { name: "Mark “Water the plants” as done" })).toBeNull()
  expect(screen.getByText(/1 thing done today/)).toBeTruthy()
  expect(posts[0].body).toMatchObject({ type: "done", taskId: "a".repeat(64) })

  fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "With someone?" }))
  expect(screen.getByText("Who did it with you?")).toBeTruthy()
  const sheet = screen.getByRole("dialog")
  fireEvent.click(within(sheet).getByRole("button", { name: /Bob/ }))
  fireEvent.click(screen.getByRole("button", { name: "Done with Bob" }))
  expect(posts[1].body).toMatchObject({ type: "done", taskId: "a".repeat(64), with: [expect.objectContaining({ name: "Bob" })] })
  expect(screen.getByText(/by Leen and Bob/)).toBeTruthy()
  await act(async () => posts.forEach((p) => p.answer({ ok: true })))
})

test("if the server says no, it says so and the todo comes back", async () => {
  render(<HubHome initial={today()} mode="me" embedded />)
  fireEvent.click(screen.getByRole("button", { name: "Mark “Water the plants” as done" }))
  await act(async () => posts[0].answer({ error: "Nope" }))
  expect(screen.getByText(/Not saved: Nope/)).toBeTruthy()
})

test("on /today: Check in until you're in, then Check someone in (never both)", () => {
  const { unmount } = render(<HubHome initial={today()} mode="me" embedded />)
  expect(screen.getByText("Check in")).toBeTruthy()
  expect(screen.queryByText("Check someone in")).toBeNull()
  unmount()
  const leen = { key: "k1", name: "Leen", discordId: "1", avatar: null, arrivedAt: now - 30_000 } as HubToday["visitors"][number]
  render(<HubHome initial={today({ visitors: [...today().visitors, leen], peopleCount: 2 })} mode="me" embedded />)
  expect(screen.queryByText("Check in")).toBeNull()
  expect(screen.getByText("Check someone in")).toBeTruthy()
})
