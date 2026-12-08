/**
 * @jest-environment node
 */
import { expect, jest, test } from "@jest/globals"

process.env.AUTH_SECRET = "test-secret"
const published: Array<{ tags: string[][]; sk: string }> = []
let relayEvents: unknown[] = []
jest.mock("nostr-tools/pure", () => ({
  getPublicKey: (sk: Uint8Array) => require("crypto").createHash("sha256").update(sk).digest("hex"),
  finalizeEvent: (e: { tags: string[][] }, sk: Uint8Array) => (published.push({ tags: e.tags, sk: Buffer.from(sk).toString("hex") }), { ...e, id: "f".repeat(64), pubkey: "" }),
}))
jest.mock("nostr-tools/pool", () => ({ SimplePool: class { querySync = async () => relayEvents; publish = () => [Promise.resolve("ok")] } }))

/* eslint-disable @typescript-eslint/no-require-imports */
const { deleteTask, personPubkey, personSecret, KIND_TASK, TASKLIST_ID } = require("@/lib/hub-tasklist") as typeof import("@/lib/hub-tasklist")
/* eslint-enable @typescript-eslint/no-require-imports */

const task = (id: string, pubkey: string, name: string) => ({ id: id.repeat(64), pubkey, kind: KIND_TASK, created_at: 1_800_000_000, content: "Fix the door", sig: "", tags: [["t", TASKLIST_ID], ["name", name]] })
const leen = { discordId: "618897639836090398", name: "Leen" }

test("a todo is deleted with its creator's key: a member, a guest by the name it carries; not one added on tasklist.sh", async () => {
  relayEvents = [task("1", personPubkey(leen), "Leen"), task("2", personPubkey({ name: "Bob" }), "Bob"), task("3", "c".repeat(64), "Someone on tasklist.sh")]
  const members = async () => [{ discordId: "1", name: "Ana" }, leen]
  expect(await deleteTask("1".repeat(64), members)).toBe("deleted")
  expect(published.at(-1)).toMatchObject({ sk: Buffer.from(personSecret(leen)).toString("hex") })
  expect(published.at(-1)!.tags).toContainEqual(["action", "delete"])
  expect(await deleteTask("2".repeat(64), members)).toBe("deleted")
  expect(published.at(-1)!.sk).toBe(Buffer.from(personSecret({ name: "Bob" })).toString("hex"))
  expect(await deleteTask("3".repeat(64), members)).toBe("not-ours")
  expect(await deleteTask("9".repeat(64), members)).toBe("not-found")
})
