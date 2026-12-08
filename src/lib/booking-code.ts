import { Resend } from "resend"

import { fromSite } from "./email-address"
import { isMemberEmail } from "./member-activation"
import { issueLinkCode, verifyLinkCode } from "./member-link-code"
import { memberIdForEmail } from "./membership"
import { codeSecret, normalizeEmail } from "./partner-email"
import { callBotLogin } from "./token-bot"

/**
 * The 6-digit code that proves a room-booking request comes from the owner of
 * the address (no more spam requests in hello@'s inbox).
 *
 * Someone already in our books (an Odoo contact: a customer or a member) gets
 * the bot's sign-in code (lib/token-bot.ts callBotLogin): typing it signs them
 * in, and they book the room themselves, as on their dashboard (members at
 * the member price, others at the regular one). Someone new gets a code from
 * the site (stateless, lib/member-link-code.ts) and their request goes to the
 * team, who onboard them. The browser gets the same answer either way.
 */

const ACCOUNT = "booking-request"
const target = (email: string) => `email:${normalizeEmail(email)}`

/** Codes mailed per address, per process: a few an hour. */
const sent = new Map<string, number[]>()
const MAX_CODES_PER_HOUR = 3
/** Wrong codes per address, per process: a code has a million values, so five tries per quarter hour. */
const tries = new Map<string, number[]>()
const MAX_TRIES = 5
const TRIES_WINDOW_MS = 15 * 60_000

export type CodeResult = { ok: true } | { ok: false; error: string; status: number }

export async function sendBookingCode(rawEmail: string, now = Date.now()): Promise<CodeResult> {
  const email = normalizeEmail(rawEmail)
  const recent = (sent.get(email) ?? []).filter((t) => now - t < 3_600_000)
  if (recent.length >= MAX_CODES_PER_HOUR) return { ok: false, error: "Too many codes for this address: try again in an hour.", status: 429 }
  sent.set(email, [...recent, now])
  if (sent.size > 10_000) sent.clear()

  // The bot emails a sign-in code only to an address Odoo knows, and tells us (`sent`) whether it did.
  const answer = await callBotLogin("code", { email })
  const botSent = (answer.body as { sent?: boolean }).sent
  if (answer.body.ok && (botSent === true || (botSent === undefined && isMemberEmail(memberIdForEmail(email))))) return { ok: true }
  if (!answer.body.ok && answer.status === 429) return { ok: false, error: answer.body.error ?? "Too many codes: wait a minute.", status: 429 }
  const secret = codeSecret()
  const code = secret && issueLinkCode(ACCOUNT, target(email), now, secret)
  if (!code) return { ok: false, error: "Booking requests aren't available right now.", status: 503 }
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: fromSite(),
      to: [email],
      subject: `${code} is your Commons Hub code`,
      text: `Your code to send your room booking request: ${code}\n\nIt works for about fifteen minutes. If you didn't ask for it, you can ignore this email.\n\nCommons Hub Brussels`,
      html: `<p>Your code to send your room booking request:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">${code}</p><p>It works for about fifteen minutes. If you didn't ask for it, you can ignore this email.</p><p>Commons Hub Brussels</p>`,
    })
  } catch (error) {
    console.error("[booking-code] could not send the code:", error)
    return { ok: false, error: "Could not send the code, please try again.", status: 502 }
  }
  return { ok: true }
}

/** Whether `code` is this address's current booking code. A few wrong tries, then a pause. */
export function checkBookingCode(rawEmail: string, code: string, now = Date.now()): "ok" | "wrong" | "too-many" {
  const email = normalizeEmail(rawEmail)
  const recent = (tries.get(email) ?? []).filter((t) => now - t < TRIES_WINDOW_MS)
  if (recent.length >= MAX_TRIES) return "too-many"
  if (verifyLinkCode(ACCOUNT, target(email), code.replace(/\s/g, ""), now, codeSecret())) {
    tries.delete(email)
    return "ok"
  }
  tries.set(email, [...recent, now])
  if (tries.size > 10_000) tries.clear()
  return "wrong"
}
