import { beforeEach, describe, expect, jest, test } from "@jest/globals"

const mockSendEmail = jest.fn<(m: { to: string[]; subject: string }) => Promise<unknown>>()
const mockBotLogin = jest.fn<(step: string, body: { email: string }) => Promise<{ status: number; body: { ok: boolean; error?: string } }>>()
const mockIsMember = jest.fn<(hash: string | null) => boolean>()

jest.mock("resend", () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: (m: { to: string[]; subject: string }) => mockSendEmail(m) } })) }))
jest.mock("@/lib/token-bot", () => ({ callBotLogin: (step: string, body: { email: string }) => mockBotLogin(step, body) }))
jest.mock("@/lib/partner-email", () => ({
  codeSecret: () => (process.env.AUTH_SECRET ? `partner-email:${process.env.AUTH_SECRET}` : null),
  normalizeEmail: (e: string) => e.trim().toLowerCase(),
}))
jest.mock("@/lib/member-activation", () => ({ isMemberEmail: (h: string | null) => mockIsMember(h) }))

process.env.AUTH_SECRET = "test-auth-secret"
process.env.EMAIL_HASH_SALT = "test-salt"

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { issueLinkCode } = require("@/lib/member-link-code") as typeof import("@/lib/member-link-code")
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { checkBookingCode, sendBookingCode } = require("@/lib/booking-code") as typeof import("@/lib/booking-code")

const codeFor = (email: string, now = Date.now()) => issueLinkCode("booking-request", `email:${email}`, now, `partner-email:${process.env.AUTH_SECRET}`)!

beforeEach(() => {
  mockSendEmail.mockReset().mockResolvedValue({})
  mockBotLogin.mockReset().mockResolvedValue({ status: 200, body: { ok: true, sent: false } as { ok: boolean } })
  mockIsMember.mockReset().mockReturnValue(false)
})

describe("room booking request codes", () => {
  test("anyone gets a 6-digit code by email, and it checks out", async () => {
    expect(await sendBookingCode("Someone@Example.org")).toEqual({ ok: true })
    expect(mockSendEmail).toHaveBeenCalledTimes(1)
    const { to, subject } = mockSendEmail.mock.calls[0][0]
    expect(to).toEqual(["someone@example.org"])
    const code = subject.match(/^(\d{6}) /)?.[1]
    expect(code).toBe(codeFor("someone@example.org"))
    expect(checkBookingCode("someone@example.org", code!)).toBe("ok")
  })

  test("someone in our books (customer or member) gets the bot's sign-in code instead", async () => {
    mockBotLogin.mockResolvedValue({ status: 200, body: { ok: true, sent: true } as { ok: boolean } })
    expect(await sendBookingCode("customer@example.org")).toEqual({ ok: true })
    expect(mockBotLogin).toHaveBeenCalledWith("code", { email: "customer@example.org" })
    expect(mockSendEmail).not.toHaveBeenCalled()
  })

  test("an older bot that doesn't say: members get its code, others the site's", async () => {
    mockBotLogin.mockResolvedValue({ status: 200, body: { ok: true } })
    mockIsMember.mockReturnValue(true)
    expect(await sendBookingCode("member@example.org")).toEqual({ ok: true })
    expect(mockSendEmail).not.toHaveBeenCalled()
    mockIsMember.mockReturnValue(false)
    expect(await sendBookingCode("new@example.org")).toEqual({ ok: true })
    expect(mockSendEmail).toHaveBeenCalledTimes(1)
  })

  test("a code for another address doesn't work", () => {
    expect(checkBookingCode("a@example.org", codeFor("b@example.org"))).toBe("wrong")
  })

  test("five wrong codes, then a pause, even for the right one", () => {
    const email = "guess@example.org"
    const wrong = codeFor(email) === "000000" ? "111111" : "000000"
    for (let i = 0; i < 5; i++) expect(checkBookingCode(email, wrong)).toBe("wrong")
    expect(checkBookingCode(email, codeFor(email))).toBe("too-many")
  })

  test("three codes an hour per address", async () => {
    for (let i = 0; i < 3; i++) expect((await sendBookingCode("many@example.org")).ok).toBe(true)
    expect(await sendBookingCode("many@example.org")).toMatchObject({ ok: false, status: 429 })
  })
})
