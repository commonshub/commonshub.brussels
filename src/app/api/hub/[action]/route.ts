import { NextResponse } from "next/server"
import Stripe from "stripe"

import { auth } from "@/auth"
import { isMember } from "@/lib/admin-check"
import { orgPaysMemberPrice, personPaysMemberPrice } from "@/lib/member-price"
import { type BotInvoice, checkoutParams } from "@/lib/invoice-payment"
import { publicOrigin } from "@/lib/public-origin"
import { ALLOWED_FIELDS, type BotEndpoint, type BotIdentity, botIdentity, callTokenBot, isTestIdentity, pickFields } from "@/lib/token-bot"

export const dynamic = "force-dynamic"

/**
 * POST /api/hub/{options,availability,cowork,guestpass,book,orgs,org,vat,paybook,paycowork}:
 * the dashboard's booking dialogs, passed on to the bot for the signed-in
 * member (who they are comes from the session, never from the request).
 *
 * paybook / paycowork with `pay: "card"`: once the bot has made the invoice,
 * a Stripe Checkout for its total is created here and its URL added to the
 * answer. If that fails the booking stands and the invoice can be paid by
 * transfer.
 *
 * A test user (session.user.testMode, signed in with an email code) books
 * through the bot as a test user (euros only, invoices in the test copy of
 * Odoo, nothing booked for real) and pays with Stripe's sandbox
 * (STRIPE_TEST_SECRET_KEY).
 */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  if (!(action in ALLOWED_FIELDS)) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 })
  const session = await auth()
  const who = botIdentity(session?.user)
  const test = isTestIdentity(who)
  // A Discord id must be a member's; a test user or an email user (an Odoo contact) pays in euros.
  if (!who || (typeof who === "string" && !(await isMember()))) return NextResponse.json({ ok: false, error: "Members only" }, { status: 403 })
  const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
  if (action === "payinvoice") return payInvoice(request, who, test, Number(body.invoiceId))
  const fields = pickFields(action, body)
  if (PRICED.has(action) && (await paysMemberPrice(who, session?.user?.email, fields.org))) fields.memberPrice = true
  const answer = await callTokenBot(action as BotEndpoint, who, fields)

  const invoice = (answer.body as { invoice?: BotInvoice }).invoice
  if ((action === "paybook" || action === "paycowork" || action === "subscribecowork") && answer.body.ok && body.pay === "card" && invoice) {
    const secretKey = test ? process.env.STRIPE_TEST_SECRET_KEY : process.env.STRIPE_SECRET_KEY
    if (!secretKey) return NextResponse.json({ ...answer.body, checkoutError: "Card payment isn't available right now: pay by bank transfer." }, { status: answer.status })
    const b = answer.body as { room?: { name: string }; item?: { label: string } }
    const what = b.room?.name ?? b.item?.label ?? (action === "subscribecowork" ? "Unlimited coworking, first month" : "Commons Hub booking")
    try {
      const checkout = await new Stripe(secretKey).checkout.sessions.create(checkoutParams(invoice, what, publicOrigin(request)))
      return NextResponse.json({ ...answer.body, checkoutUrl: checkout.url }, { status: answer.status })
    } catch (error) {
      console.error("[hub] Stripe Checkout for", invoice.number, "failed:", error)
      return NextResponse.json({ ...answer.body, checkoutError: "We couldn't open the card payment: pay by bank transfer instead." }, { status: answer.status })
    }
  }
  return NextResponse.json(answer.body, { status: answer.status })
}

/** The answers with a price in them, and the payments. */
const PRICED = new Set(["options", "availability", "paybook", "paycowork"])

/**
 * Whether the member price applies where the bot can't tell (lib/member-price.ts): someone signed
 * in by email who is a member or a member organisation's contact, or a booking invoiced to a member
 * organisation. The bot already gives it to Discord members and test users.
 */
async function paysMemberPrice(who: BotIdentity, email: string | null | undefined, org: unknown): Promise<boolean> {
  if (typeof who === "string" || isTestIdentity(who)) return false
  if (await personPaysMemberPrice(email)) return true
  const id = Number(org)
  if (!Number.isInteger(id) || id <= 0) return false
  const orgs = await callTokenBot("orgs", who).catch(() => null)
  const list = orgs?.body.ok ? ((orgs.body as { orgs?: Array<{ id: number; name?: string; email?: string | null }> }).orgs ?? []) : []
  return orgPaysMemberPrice(list.find((o) => o.id === id))
}

/**
 * Pay what is left on one of the member's booking invoices by card: the amount comes from the bot
 * (the invoice in Odoo), never from the browser. Stripe's sandbox for a test user.
 */
async function payInvoice(request: Request, who: BotIdentity, test: boolean, invoiceId: number) {
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) return NextResponse.json({ ok: false, error: "invoiceId is required" }, { status: 400 })
  const secretKey = test ? process.env.STRIPE_TEST_SECRET_KEY : process.env.STRIPE_SECRET_KEY
  if (!secretKey) return NextResponse.json({ ok: false, error: "Card payment isn't available right now: pay by bank transfer." }, { status: 503 })
  type Listed = { kind: string; label: string; invoice: (BotInvoice & { due: number }) | null }
  const lists = await Promise.all([callTokenBot("mine", who), callTokenBot("mine", who, { past: true })])
  let found = lists.flatMap((a) => (a.body.ok ? ((a.body as { bookings?: Listed[] }).bookings ?? []) : [])).find((b) => b.invoice?.id === invoiceId)
  if (!found) {
    // Not a booking: one of their unpaid invoices in Odoo (a subscription, an invoice made by hand).
    type Unpaid = { id: number; number: string; total: number; due: number; communication: string; label: string }
    const u = await callTokenBot("unpaid", who)
    const inv = u.body.ok ? ((u.body as { invoices?: Unpaid[] }).invoices ?? []).find((i) => i.id === invoiceId) : undefined
    if (inv) found = { kind: "invoice", label: inv.label, invoice: { id: inv.id, number: inv.number, total: inv.total, due: inv.due, communication: inv.communication } as unknown as BotInvoice & { due: number } }
  }
  if (!found?.invoice) return NextResponse.json({ ok: false, error: "That invoice isn't one of yours." }, { status: 404 })
  if (!(found.invoice.due > 0)) return NextResponse.json({ ok: false, error: "Nothing is left to pay on this invoice." }, { status: 409 })
  try {
    const checkout = await new Stripe(secretKey).checkout.sessions.create(checkoutParams({ ...found.invoice, total: found.invoice.due, sentTo: null } as BotInvoice, found.label, publicOrigin(request)))
    return NextResponse.json({ ok: true, checkoutUrl: checkout.url })
  } catch (error) {
    console.error("[hub] Stripe Checkout for invoice", invoiceId, "failed:", error)
    return NextResponse.json({ ok: false, error: "We couldn't open the card payment: pay by bank transfer instead." }, { status: 502 })
  }
}
