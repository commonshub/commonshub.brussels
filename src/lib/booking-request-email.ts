/**
 * The confirmation of a booking request from someone not signed in (/book as a guest): one email
 * to them, hello@ in cc, with everything they asked for (Xavier, 2026-12-21). The team answers
 * from hello@ (reply all) to confirm.
 */

import { CATERING_NOTE } from "@/lib/room-options"

export const HUB_EMAIL = "hello@commonshub.brussels"

export type BookingRequestDetails = {
  name: string
  email: string
  organisation?: string
  roomName: string
  /** "Monday 12 January 2027 at 10:00" */
  when: string
  duration: number
  people: number | string
  options: string[]
  isPrivate: boolean
  notes?: string
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const hours = (h: number) => (h === 0.5 ? "30 minutes" : `${h} hour${h === 1 ? "" : "s"}`)

/** The request's details, as label and value. */
export function requestRows(d: BookingRequestDetails): [string, string][] {
  return [
    ["Room", d.roomName],
    ["When", d.when],
    ["Duration", hours(Number(d.duration) || 0)],
    ["Number of people", String(d.people)],
    ...(d.options.length ? [["Options", d.options.join(", ")] as [string, string]] : []),
    ["Event", d.isPrivate ? "Private (not on the public calendar)" : "Public"],
    ["Name", d.name],
    ["Email", d.email],
    ...(d.organisation ? [["Organisation", d.organisation] as [string, string]] : []),
    ...(d.notes?.trim() ? [["Notes", d.notes.trim()] as [string, string]] : []),
  ]
}

export function bookingRequestEmail(d: BookingRequestDetails): { subject: string; html: string; text: string } {
  const subject = `Booking request: ${d.roomName}, ${d.when}`
  const catering = d.options.includes("Catering")
  const rows = requestRows(d)
  const html = `<p>Hi ${esc(d.name)},</p>
<p>Thank you for your booking request at the Commons Hub Brussels. Here is what you asked for:</p>
<table cellpadding="4" cellspacing="0" style="border-collapse:collapse">
${rows.map(([k, v]) => `<tr><td style="vertical-align:top;font-weight:bold;padding-right:12px">${esc(k)}</td><td>${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("\n")}
</table>
${catering ? `<p><strong>Catering:</strong> ${esc(CATERING_NOTE)}</p>` : ""}
<p>We will review your request and get back to you shortly to confirm your booking. ${esc(HUB_EMAIL)} is in copy: just reply to this email if anything changes.</p>
<p>Best regards,<br>The Commons Hub Brussels team</p>`
  const text = [
    `Hi ${d.name},`,
    "",
    "Thank you for your booking request at the Commons Hub Brussels. Here is what you asked for:",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(catering ? ["", `Catering: ${CATERING_NOTE}`] : []),
    "",
    `We will review your request and get back to you shortly to confirm your booking. ${HUB_EMAIL} is in copy: just reply to this email if anything changes.`,
    "",
    "Best regards,",
    "The Commons Hub Brussels team",
  ].join("\n")
  return { subject, html, text }
}
