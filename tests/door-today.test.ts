/**
 * After opening the door from the dashboard, a member sees who came to the
 * hub today: from the door's log, since midnight in Brussels, each person
 * once with their first arrival, a Discord avatar when the door knows one.
 */
import { describe, expect, test } from "@jest/globals"

import { avatarsFromHome, todaysVisitors, type DoorLogEntry } from "@/lib/door-today"

const HOME = `<img class="today-avatar" src="https://cdn.discordapp.com/avatars/618897639836090398/974691a2ce85eb1d10e2cb6f97cbb22d.webp" alt="Avatar">
<img class="avatar" src="https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp" alt="Avatar">`

const log: DoorLogEntry[] = [
  { timestamp: "2026-10-25T21:30:00Z", status: "granted", name: "Night owl", method: "discord", userId: "1" },
  { timestamp: "2026-10-26T07:37:41Z", status: "granted", name: "Leen", method: "discord", userId: "618897639836090398", username: "leen8610" },
  { timestamp: "2026-10-26T08:10:00Z", status: "denied", name: "Nope", method: "discord", userId: "2" },
  { timestamp: "2026-10-26T09:00:00Z", status: "granted", name: "Leo", method: "signature", reason: "Coworking pass" },
  { timestamp: "2026-10-26T10:00:00Z", status: "granted", name: "Leen", method: "discord", userId: "618897639836090398" },
  { timestamp: "2026-10-26T10:05:00Z", status: "granted", name: "Token User", method: "token" },
  { timestamp: "2026-10-26T11:00:00Z", status: "granted", name: "xdamman", method: "signature", reason: "Member (website)" },
]

describe("todaysVisitors", () => {
  test("today in Brussels, granted only, each once at first arrival, guests marked, me with my avatar", () => {
    const vs = todaysVisitors(log, avatarsFromHome(HOME), new Date("2026-10-26T12:00:00Z"), { username: "xdamman", avatar: "https://cdn/me.png" })
    expect(vs.map((v) => [v.name, new Date(v.arrivedAt).toISOString().slice(11, 16), v.guest, v.avatar])).toEqual([
      ["Leen", "07:37", false, "https://cdn.discordapp.com/avatars/618897639836090398/974691a2ce85eb1d10e2cb6f97cbb22d.png?size=96"],
      ["Leo", "09:00", true, null],
      ["xdamman", "11:00", false, "https://cdn/me.png"],
    ])
  })

  test("members without a profile yet link to /members/<Discord id>; guests and me don't", () => {
    const vs = todaysVisitors(log, new Map(), new Date("2026-10-26T12:00:00Z"), { username: "xdamman", avatar: null })
    expect(vs.map((v) => [v.name, v.profileUrl])).toEqual([
      ["Leen", "/members/618897639836090398"],
      ["Leo", undefined],
      ["xdamman", undefined],
    ])
    const signedGuest = todaysVisitors([{ timestamp: "2026-10-26T09:00:00Z", status: "granted", name: "Guest", method: "signature", userId: "618897639836090398", reason: "Guest pass" }], new Map(), new Date("2026-10-26T12:00:00Z"))
    expect(signedGuest[0].profileUrl).toBeUndefined()
  })

  test("a member with a profile on the site links to it (it has the button to message them)", () => {
    const vs = todaysVisitors(log, new Map(), new Date("2026-10-26T12:00:00Z"), { username: "xdamman", avatar: null }, new Map([["618897639836090398", "leen8610"]]))
    expect(vs[0].profileUrl).toBe("/members/leen8610")
  })

  test("opening from the website logs only a username: the same member as their other entries, shown once", () => {
    const day = [
      { timestamp: "2026-12-08T07:36:32Z", status: "granted", name: "Xavier", username: "xdamman", userId: "689614876515237925", method: "shortcut" },
      { timestamp: "2026-12-08T09:06:58Z", status: "granted", name: "xdamman", method: "signature", reason: "Member (website)" },
      { timestamp: "2026-12-08T09:30:00Z", status: "granted", name: "leen8610", method: "signature", reason: "Member (website)" },
      { timestamp: "2026-12-08T09:40:00Z", status: "granted", name: "xdamman", method: "signature", reason: "Guest pass" },
    ]
    const vs = todaysVisitors(day, new Map(), new Date("2026-12-08T12:00:00Z"), undefined, new Map([["618897639836090398", "leen8610"]]))
    expect(vs.map((v) => [v.name, v.discordId ?? null, v.guest])).toEqual([
      ["Xavier", "689614876515237925", false],
      ["leen8610", "618897639836090398", false],
      ["xdamman", null, true],
    ])
    expect(vs[0].lastSeenAt).toBe(Date.parse("2026-12-08T09:06:58Z"))
  })

  test("21:30 UTC on the 25th is already the 26th in Brussels in summer time", () => {
    const vs = todaysVisitors([{ timestamp: "2026-06-25T22:30:00Z", status: "granted", name: "Early", userId: "9" }], new Map(), new Date("2026-06-26T08:00:00Z"))
    expect(vs.map((v) => v.name)).toEqual(["Early"])
  })
})
