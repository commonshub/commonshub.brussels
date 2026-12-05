import { matchMembers, type NamedMember } from "@/lib/member-match"

const m = (username: string, ...names: string[]): NamedMember => ({
  id: username,
  username,
  displayName: names[0] ?? username,
  avatar: null,
  names: [username, ...names],
})

const people = [m("sunnyleen", "Leen"), m("leendert"), m("xdamman", "Xavier Damman"), m("benoit_b", "Benoît"), m("colleen99")]

describe("tablet name autocomplete", () => {
  it("finds a username containing the query, not only starting with it", () => {
    expect(matchMembers([m("sunnyleen")], "Leen").map((p) => p.username)).toEqual(["sunnyleen"])
  })
  it("matches on the name too, and ranks prefix matches first", () => {
    expect(matchMembers(people, "leen").map((p) => p.username)).toEqual(["sunnyleen", "leendert", "colleen99"])
  })
  it("matches a later word and ignores accents", () => {
    expect(matchMembers(people, "damman")[0].username).toBe("xdamman")
    expect(matchMembers(people, "benoit")[0].username).toBe("benoit_b")
  })
  it("returns nothing for an empty query", () => {
    expect(matchMembers(people, "  ")).toEqual([])
  })
})
