/** Publishing never waits on the relays: the event is kept (reads show it) and retried in the background. */
let attempts = 0
let relaysUp = false

jest.mock("nostr-tools/pure", () => ({
  getPublicKey: (sk: Uint8Array) => Buffer.from(sk).toString("hex"),
  finalizeEvent: (e: { tags: string[][]; kind: number; created_at: number; content: string }, sk: Uint8Array) => ({ ...e, id: require("crypto").randomBytes(32).toString("hex"), pubkey: Buffer.from(sk).toString("hex"), sig: "" }),
}))
jest.mock("nostr-tools/pool", () => ({
  SimplePool: class {
    querySync = async () => []
    publish = () => (attempts++, [relaysUp ? Promise.resolve("ok") : new Promise((_, no) => setTimeout(() => no(new Error("down")), 5))])
  },
}))

process.env.AUTH_SECRET = "test"
jest.mock("@/settings/settings.json", () => ({ hub: { tasklistId: "list" } }))

import { addTask, listEvents, markDone, pendingEvents } from "@/lib/hub-tasklist"

test("an added task shows at once, even with every relay down, and is retried until one takes it", async () => {
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] })
  const t0 = Date.now()
  const task = await addTask("Water the plants", { name: "Leen" })
  expect(Date.now() - t0).toBeLessThan(50)
  expect((await listEvents()).some((e) => e.id === task.id)).toBe(true)

  await jest.advanceTimersByTimeAsync(10)
  expect(pendingEvents()).toBe(1)
  relaysUp = true
  await jest.advanceTimersByTimeAsync(3_000)
  expect(pendingEvents()).toBe(0)
  expect(attempts).toBeGreaterThanOrEqual(2)
  jest.useRealTimers()
})

test("marking done twice for the same person publishes one done", async () => {
  relaysUp = true
  const task = await addTask("Empty the dishwasher", { name: "Bob" })
  await markDone(task.id, [{ name: "Bob" }])
  await markDone(task.id, [{ name: "Bob" }, { name: "Ana" }])
  const dones = (await listEvents()).filter((e) => e.kind === 2101 && e.tags.some((t) => t[0] === "e" && t[1] === task.id))
  expect(dones).toHaveLength(2)
})
