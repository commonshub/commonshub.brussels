/**
 * @jest-environment jsdom
 *
 * An admin looking at someone's dashboard: the top bar shows that person and their balance.
 */
import { act, render, screen, waitFor } from "@testing-library/react"

const me = { user: { discordId: "111111", username: "xavier", avatar: "abc" } }
jest.mock("next-auth/react", () => ({ useSession: () => ({ data: me, status: "authenticated" }), signOut: jest.fn() }))
jest.mock("@/components/nostr-outbox-badge", () => ({ NostrOutboxBadge: () => null }))
jest.mock("@/components/sign-in-dialog", () => ({ SignInDialog: () => null }))

import { Header } from "@/components/header"
import { ViewingAs } from "@/hooks/use-shown-user"

const BALANCE: Record<string, number> = { "111111": 1186, "222222": 7 }
beforeEach(() => {
  global.fetch = jest.fn(async (url: string) => ({ ok: true, json: async () => ({ balance: BALANCE[url.split("/")[3]] }) })) as unknown as typeof fetch
})
const pill = () => screen.queryAllByTitle(/tokens/i).map((e) => e.textContent?.replace("tokens", ""))

test("their balance and account while viewing, mine again after", async () => {
  const { rerender } = render(<><Header /></>)
  await waitFor(() => expect(pill()).toEqual(["1,186", "1,186"]))
  await act(async () => rerender(<><Header /><ViewingAs discordId="222222" username="daphne7886" avatar={null} /></>))
  await waitFor(() => expect(pill()).toEqual(["7", "7"]))
  expect(screen.getByRole("button", { name: "Viewing as daphne7886" }).textContent).toBe("D")
  await act(async () => rerender(<><Header /></>))
  await waitFor(() => expect(pill()).toEqual(["1,186", "1,186"]))
  expect(screen.getByRole("button", { name: "Your account" })).toBeTruthy()
})

test("someone viewed by email has no tokens: mine never show as theirs", async () => {
  render(<><Header /><ViewingAs name="Joy" username="Joy" email="joy@example.org" /></>)
  await waitFor(() => expect(screen.getByRole("button", { name: "Viewing as Joy" })).toBeTruthy())
  expect(pill()).toEqual([])
})
