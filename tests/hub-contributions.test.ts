/**
 * @jest-environment node
 */
jest.mock("@/lib/hub-tasklist", () => ({ listEvents: async () => [] }))
jest.mock("@/lib/nostr-trust", () => ({ trustedKeys: async () => new Set() }))

import { contributionChanges, contributionMessage, vouchedTasks } from "@/lib/hub-contributions"
import type { SignedEvent } from "@/lib/hub-events"
import type { HubTask } from "@/lib/hub-types"

const NOW = Date.parse("2027-01-10T12:00:00Z")
const ID = "a".repeat(64)
const task = (over: Partial<HubTask> = {}): HubTask => ({ id: ID, title: "Hoover the coworking", createdAt: NOW - 3_600_000, done: true, doneAt: NOW - 11_000, doneBy: ["Daphné"], donePeople: [{ name: "Daphné", discordId: "123456" }], ...over })
const posted = (content = contributionMessage(task())) => [{ id: "m1", taskId: ID, content }]

test("the message names who did it, and links to the todo; no markdown or mention from a title", () => {
  expect(contributionMessage(task())).toBe(`✅ <@123456> did “[Hoover the coworking](<https://commonshub.brussels/today#todo-${ID}>)”. Thank you!`)
  const m = contributionMessage(task({ title: "Tell @everyone [x](https://evil)", doneBy: ["Bob <@1>"], donePeople: [{ name: "Bob <@1>" }] }))
  expect(m).not.toMatch(/@everyone|<@1>|\]\(https/)
})

test("ten seconds to undo, then posted once", () => {
  expect(contributionChanges([task({ doneAt: NOW - 9_000 })], [], NOW)).toEqual([])
  expect(contributionChanges([task()], [], NOW)).toEqual([{ do: "post", content: contributionMessage(task()) }])
  expect(contributionChanges([task()], posted(), NOW)).toEqual([])
  expect(contributionChanges([task({ doneAt: NOW - 25 * 3_600_000 })], [], NOW)).toEqual([])
  expect(contributionChanges([task()], [], NOW, NOW)).toEqual([])
})

test("undone later: taken back; someone added: edited", () => {
  expect(contributionChanges([task({ done: false, doneAt: undefined, doneBy: [], donePeople: undefined })], posted(), NOW)).toEqual([{ do: "delete", messageId: "m1" }])
  const both = task({ doneBy: ["Daphné", "Bob"], donePeople: [{ name: "Daphné", discordId: "123456" }, { name: "Bob" }] })
  expect(contributionChanges([both], posted(), NOW)).toEqual([{ do: "edit", messageId: "m1", content: contributionMessage(both) }])
  // Not on the list (relays not answering): left alone.
  expect(contributionChanges([], posted(), NOW)).toEqual([])
})

test("only a done we can vouch for is told; one posted before a restart is not taken back", () => {
  const ev = (kind: number, id: string, pubkey: string, at: number, tags: string[][], content = ""): SignedEvent => ({ kind, id, pubkey, created_at: at, tags: [["t", "L"], ["name", "Ann"], ...tags], content, sig: "" })
  const events = [ev(2100, ID, "k", 1, [], "Water"), ev(2101, "d1", "stranger", 2, [["e", ID], ["action", "done"]])]
  expect(vouchedTasks(events, new Set(), new Set(), "L")[0].done).toBe(false)
  expect(vouchedTasks(events, new Set(["stranger"]), new Set(), "L")[0].done).toBe(true)
  expect(vouchedTasks(events, new Set(), new Set(["d1"]), "L")[0].done).toBe(true)
  expect(contributionChanges([task({ done: false })], posted(), NOW, 0, [task()])).toEqual([])
})
