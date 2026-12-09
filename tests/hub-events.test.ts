import { actionTemplate, commentTemplate, foldTasks, presenceTemplate, taskTemplate, type SignedEvent, type Template } from "@/lib/hub-events"
import { isMine, orderTodos } from "@/lib/hub-types"

let n = 0
/** A signed event, as a device would make it (the fold doesn't check signatures: the relays do). */
const signed = (t: Template, pubkey: string): SignedEvent => ({ ...t, pubkey, id: (++n).toString(16).padStart(64, "0"), sig: "" })
const LIST = "list"
const TABLET = "a".repeat(64)
const PHONE = "b".repeat(64)
const STRANGER = "c".repeat(64)
const ana = { name: "Ana", discordId: "111111" }
const bob = { name: "Bob" }

test("a device signs for whoever it names: the name shows, and a member's Discord id comes along", () => {
  const task = signed(taskTemplate("Water the plants", ana, 100, LIST), TABLET)
  expect(task.tags).toEqual(expect.arrayContaining([["t", LIST], ["client", "commonshub.brussels"], ["name", "Ana"], ["discord", "111111"]]))
  const claim = signed(actionTemplate(task.id, "claim", bob, 101, LIST), TABLET)
  expect(claim.tags).not.toContainEqual(expect.arrayContaining(["discord"]))
  const [t] = foldTasks([task, claim], LIST).tasks
  expect(t).toMatchObject({ title: "Water the plants", createdBy: "Ana", creatorDiscordId: "111111", creatorKey: TABLET, assignee: "Bob", assigneeKey: TABLET })
  expect(t.assigneeDiscordId).toBeUndefined()
})

test("several people done on one device: each name shows", () => {
  const task = signed(taskTemplate("Dishes", bob, 100, LIST), TABLET)
  const done = [ana, bob].map((p, i) => signed(actionTemplate(task.id, "done", p, 101 + i, LIST), TABLET))
  expect(foldTasks([task, ...done], LIST).tasks[0]).toMatchObject({ done: true, doneBy: ["Ana", "Bob"] })
})

test("on the site, a vouched device may delete and unclaim a todo another device made; a stranger may not", () => {
  const task = signed(taskTemplate("Trash", bob, 100, LIST), TABLET)
  const claim = signed(actionTemplate(task.id, "claim", bob, 101, LIST), TABLET)
  const strangerUnclaim = signed(actionTemplate(task.id, "unclaim", bob, 102, LIST), STRANGER)
  const strangerDelete = signed(actionTemplate(task.id, "delete", bob, 103, LIST), STRANGER)
  const trusted = new Set([TABLET, PHONE])
  expect(foldTasks([task, claim, strangerUnclaim, strangerDelete], LIST, { trusted }).tasks[0]).toMatchObject({ assignee: "Bob" })

  const phoneUnclaim = signed(actionTemplate(task.id, "unclaim", ana, 104, LIST), PHONE)
  expect(foldTasks([task, claim, phoneUnclaim], LIST, { trusted }).tasks[0].assignee).toBeUndefined()
  const phoneDelete = signed(actionTemplate(task.id, "delete", ana, 105, LIST), PHONE)
  expect(foldTasks([task, phoneDelete], LIST, { trusted }).tasks).toEqual([])
  // tasklist.sh's own rule (no vouching): only its creator.
  expect(foldTasks([task, phoneDelete], LIST).tasks).toHaveLength(1)
})

test("comments keep line breaks; check-ins say only the day, the rest is encrypted", () => {
  const task = signed(taskTemplate("Fix the door", ana, 100, LIST), PHONE)
  const c = signed(commentTemplate(task.id, "  The hinge\r\nneeds oil  ", ana, 101, LIST), PHONE)
  expect(foldTasks([task, c], LIST).tasks[0].comments).toEqual([{ id: c.id, by: "Ana", at: 101_000, text: "The hinge\nneeds oil" }])
  const p = presenceTemplate("in", "2026-12-09", "ENCRYPTED", 100, "ab12")
  expect(p).toEqual({ kind: 30078, created_at: 100, content: "ENCRYPTED", tags: [["d", "hub-checkin:2026-12-09:ab12"], ["t", "hub-checkin:2026-12-09"]] })
})

test("assigned to you: by your Discord id on any device, else your old key or this device's", () => {
  expect(isMine({ assigneeDiscordId: "111111", assigneeKey: TABLET }, { discordId: "111111" })).toBe(true)
  expect(isMine({ assigneeDiscordId: "222222", assigneeKey: PHONE }, { discordId: "111111", deviceKey: PHONE })).toBe(false)
  expect(isMine({ assigneeKey: PHONE }, { deviceKey: PHONE })).toBe(true)
  expect(isMine({ assigneeKey: "old" }, { myTaskKey: "old" })).toBe(true)
  const list = [
    { id: "1", createdAt: 3, assignee: "Bob", assigneeKey: TABLET },
    { id: "2", createdAt: 1, assignee: "Ana", assigneeKey: TABLET, assigneeDiscordId: "111111" },
    { id: "3", createdAt: 2 },
  ]
  expect(orderTodos(list, (t) => isMine(t, { discordId: "111111" })).map((t) => t.id)).toEqual(["2", "3", "1"])
})
