/**
 * @jest-environment node
 */
import { describe, expect, jest, test } from "@jest/globals"
import { createHash } from "crypto"
import type { Event } from "nostr-tools/pure"

// nostr-tools' curves are ESM-only, which jest here does not load: a stand-in key is enough for these rules.
jest.mock("nostr-tools/pure", () => ({ getPublicKey: (sk: Uint8Array) => require("crypto").createHash("sha256").update(sk).digest("hex"), finalizeEvent: () => ({}) }))
jest.mock("nostr-tools/pool", () => ({ SimplePool: class {} }))

/* eslint-disable @typescript-eslint/no-require-imports */
const { foldTasks, KIND_ACTION, KIND_LIST_NAME, KIND_TASK, personPubkey } = require("@/lib/hub-tasklist") as typeof import("@/lib/hub-tasklist")
const { andList, personKey } = require("@/lib/hub-types") as typeof import("@/lib/hub-types")
/* eslint-enable @typescript-eslint/no-require-imports */

const LIST = "0123456789abcdef"
const ana = "a".repeat(64)
const leo = "b".repeat(64)
let t = 1_800_000_000
let n = 0
const ev = (pubkey: string, kind: number, content: string, name: string, tags: string[][] = [], list = LIST): Event => ({
  id: createHash("sha256").update(String(n++)).digest("hex"),
  pubkey,
  sig: "",
  kind,
  created_at: t++,
  content,
  tags: [...tags, ["t", list], ["name", name]],
})
const act = (sk: string, name: string, task: Event, action: string) => ev(sk, KIND_ACTION, "", name, [["e", task.id], ["action", action]])

describe("the hub's tasklist (tasklist.sh rules)", () => {
  test("tasks, claims, done by several people, and the list's name", () => {
    const compost = ev(ana, KIND_TASK, "Empty the compost bin", "Ana")
    const milk = ev(leo, KIND_TASK, "  Buy   oat milk ", "Leo")
    const events = [
      ev(ana, KIND_LIST_NAME, "Commons Hub", "Ana"),
      compost,
      milk,
      act(leo, "Leo", milk, "claim"),
      act(ana, "Ana", compost, "done"),
      act(leo, "Leo", compost, "done"),
    ]
    const { name, tasks } = foldTasks(events.reverse(), LIST)
    expect(name).toBe("Commons Hub")
    const byTitle = Object.fromEntries(tasks.map((x) => [x.title, x]))
    expect(byTitle["Buy oat milk"]).toMatchObject({ assignee: "Leo", done: false, createdBy: "Leo" })
    expect(byTitle["Empty the compost bin"]).toMatchObject({ done: true, doneBy: ["Ana", "Leo"] })
  })

  test("only the assignee unclaims, only the creator deletes; undone clears who did it", () => {
    const task = ev(ana, KIND_TASK, "Water the plants", "Ana")
    const a = foldTasks([task, act(leo, "Leo", task, "claim"), act(ana, "Ana", task, "unclaim"), act(leo, "Leo", task, "delete")], LIST).tasks
    expect(a).toHaveLength(1)
    expect(a[0].assignee).toBe("Leo")
    const b = foldTasks([task, act(leo, "Leo", task, "done"), act(ana, "Ana", task, "undone")], LIST).tasks[0]
    expect(b).toMatchObject({ done: false, doneBy: [] })
    expect(foldTasks([task, act(ana, "Ana", task, "delete")], LIST).tasks).toHaveLength(0)
  })

  test("other lists, empty titles and unknown actions are ignored", () => {
    const other = ev(ana, KIND_TASK, "Not ours", "Ana", [], "ffffffffffffffff")
    const empty = ev(ana, KIND_TASK, "   ", "Ana")
    const task = ev(ana, KIND_TASK, "Ours", "Ana")
    const tasks = foldTasks([other, empty, task, act(ana, "Ana", task, "explode")], LIST).tasks
    expect(tasks.map((x) => x.title)).toEqual(["Ours"])
    expect(tasks[0].done).toBe(false)
  })

  test("each person signs with their own key, the same every time", () => {
    const ana1 = personPubkey({ discordId: "618897639836090398", name: "Ana" }, "secret")
    expect(personPubkey({ discordId: "618897639836090398", name: "Ana B." }, "secret")).toBe(ana1)
    expect(personPubkey({ name: "Ana" }, "secret")).not.toBe(ana1)
    expect(personPubkey({ name: " ana " }, "secret")).toBe(personPubkey({ name: "Ana" }, "secret"))
    expect(personPubkey({ discordId: "618897639836090398", name: "Ana" }, "other")).not.toBe(ana1)
    expect(personKey({ name: "Jo  Smith" })).toBe("guest:jo smith")
  })

  test("names in a sentence", () => {
    expect(andList(["Ana"])).toBe("Ana")
    expect(andList(["Ana", "Leo"])).toBe("Ana and Leo")
    expect(andList(["Ana", "Leo", "Sara"])).toBe("Ana, Leo and Sara")
  })
})
