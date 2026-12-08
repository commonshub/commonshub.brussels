/**
 * Where membership applications are kept: on the community relays, as one
 * addressable event per application (kind 30078, `d` =
 * `membership-application:<id>`), signed by the site and encrypted to the
 * site's own key (NIP-44). The relays only ever see ciphertext: the name,
 * the answers and the email address are readable by the site alone, which
 * shows members everything but the email address (/members/pending) and
 * uses the address only to write to the applicant. A newer version of the
 * event (approved, paid) replaces the older one.
 *
 * Vouches are public NIP-22 comments signed by the members themselves
 * (lib/membership-application.ts buildVouch); they say who vouched, not for
 * whom beyond an opaque application id.
 */

import { createHmac, randomBytes, timingSafeEqual } from "crypto"
import { getConversationKey, encrypt, decrypt } from "nostr-tools/nip44"

import { grantGuildRole, sendDirectMessage, sendMessage, isDiscordConfigured } from "./discord"
import { tokenBalanceOf } from "./token-balance"
import { forgetRoles } from "./live-roles"
import settings from "@/settings/settings.json"
import { formatAddress, fromSite } from "./email-address"
import { buildWelcomeEmail } from "./membership-welcome"
import { KIND_ATTESTATION, KIND_COMMENT, latestAddressable, parseAttestations } from "./nostr-conventions"
import { COMMUNITY, coordinatorPubkey, publishAsSite, queryRelays, siteIdentity } from "./nostr-server"
import {
  HELLO,
  PENDING_URL,
  VOUCHES_NEEDED,
  VOUCH_EMOJI,
  buildVouch,
  applicationUri,
  buildAcceptedEmail,
  buildPaymentReminderEmail,
  buildReceivedEmail,
  buildVouchReminderEmail,
  PAYMENT_REMINDER_DAYS,
  VOUCH_REMINDER_DAYS,
  VOUCH_REMINDER_EVENTS_DAYS,
  paymentUrlFor,
  vouchersOf,
  voucherDiscordIds,
  withVouchLine,
  withEmail,
  type Application,
} from "./membership-application"

export const KIND_APP_DATA = 30078
const D_PREFIX = "membership-application:"
const T_TAG = "membership-application"

function key(): { secretKey: Uint8Array; pubkey: string; conversation: Uint8Array } {
  const id = siteIdentity()
  if (!id) throw new Error("No Nostr identity: AUTH_SECRET is not set")
  return { ...id, conversation: getConversationKey(id.secretKey, id.pubkey) }
}

export const isApplicationsConfigured = () => !!siteIdentity()

/** Save (or replace) an application on the relays. */
export async function saveApplication(a: Application): Promise<void> {
  const k = key()
  await publishAsSite({
    kind: KIND_APP_DATA,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ["d", `${D_PREFIX}${a.id}`],
      ["t", T_TAG],
      ["status", a.status],
    ],
    content: encrypt(JSON.stringify(a), k.conversation),
  })
}

/** Every application, newest first. */
export async function listApplications(): Promise<Application[]> {
  const k = key()
  const events = await queryRelays({ kinds: [KIND_APP_DATA], authors: [k.pubkey], "#t": [T_TAG], limit: 500 }, 4000)
  const out: Application[] = []
  for (const e of latestAddressable(events)) {
    try {
      out.push(JSON.parse(decrypt(e.content, k.conversation)) as Application)
    } catch {
      /* not ours, or damaged */
    }
  }
  return out.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
}

export async function getApplication(id: string): Promise<Application | null> {
  return (await listApplications()).find((a) => a.id === id) ?? null
}

// ── vouches ─────────────────────────────────────────────────────────────────

/** Members with tokens, by Discord id: asked once per process for an hour. */
const tokenCache = new Map<string, { at: number; has: boolean }>()
export async function hasTokens(discordId: string): Promise<boolean> {
  const cached = tokenCache.get(discordId)
  if (cached && Date.now() - cached.at < 3_600_000) return cached.has
  const has = (await tokenBalanceOf(discordId).catch(() => 0)) > 0
  tokenCache.set(discordId, { at: Date.now(), has })
  return has
}

/** Who vouched for each application (members with tokens, one each), by application id. */
export async function loadVouchers(ids: string[]): Promise<Map<string, Array<{ discordId: string; name: string; at: string }>>> {
  const result = new Map<string, Array<{ discordId: string; name: string; at: string }>>()
  if (!ids.length) return result
  const events = (await queryRelays({ kinds: [KIND_COMMENT], "#I": ids.map(applicationUri), "#t": ["vouch"], limit: 1000 }, 4000))
  const authors = [...new Set(events.map((e) => e.pubkey))]
  const providers = [...new Set([siteIdentity()?.pubkey, coordinatorPubkey()].filter((p): p is string => !!p))]
  const attestations = authors.length ? await queryRelays({ kinds: [KIND_ATTESTATION], authors: providers, "#p": authors, limit: 500 }) : []
  const links = parseAttestations(attestations, providers)
  // Members who vouched with their own key, and those who reacted ✅ on Discord (vouches the site signed for them).
  const discordIds = voucherDiscordIds(events, links, siteIdentity()?.pubkey)
  const holders = new Set((await Promise.all(discordIds.map(async (d) => ((await hasTokens(d)) ? d : null)))).filter(Boolean))
  for (const id of ids) result.set(id, vouchersOf(events, id, links, (d) => holders.has(d), siteIdentity()?.pubkey))
  return result
}

// ── vouching on Discord: a ✅ reaction on the application's post ──────────

/** Where applications are posted, and where the news about them goes. */
const MEMBERSHIP = settings.discord.channels.membership
/** The channel of an application's post: posts from before #membership are in #requests. */
const postChannel = (a: Pick<Application, "discordChannelId">) => a.discordChannelId ?? settings.discord.channels.requests

async function bot(path: string, init: RequestInit = {}): Promise<Response | null> {
  const token = process.env.DISCORD_BOT_TOKEN
  if (!token) return null
  return fetch(`https://discord.com/api/v10${path}`, { ...init, headers: { Authorization: `Bot ${token}`, ...(init.headers ?? {}) }, cache: "no-store" }).catch(() => null)
}

/** Who reacted with the vouch emoji on a post (people, not bots). */
async function reactors(channelId: string, messageId: string): Promise<Array<{ id: string; name: string }>> {
  const res = await bot(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(VOUCH_EMOJI)}?limit=100`)
  if (!res?.ok) return []
  const users = (await res.json()) as Array<{ id: string; username: string; global_name?: string | null; bot?: boolean }>
  return users.filter((u) => !u.bot).map((u) => ({ id: u.id, name: (u.global_name || u.username).replace(/[\n<>@]/g, "").slice(0, 60) }))
}

/** The bot's own ✅ on the post, so members only have to tap it. */
export const addVouchReaction = (channelId: string, messageId: string) => bot(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(VOUCH_EMOJI)}/@me`, { method: "PUT" })

/** Show who vouched on the application's post (lib/membership-application.ts withVouchLine). Never pings: it's an edit, and mentions are off. */
async function updateVouchLine(a: Application, vouchers: Array<{ discordId: string }>): Promise<void> {
  if (!a.discordMessageId) return
  const res = await bot(`/channels/${postChannel(a)}/messages/${a.discordMessageId}`)
  if (!res?.ok) return
  const { content } = (await res.json()) as { content: string }
  const next = withVouchLine(content, vouchers)
  if (next === content) return
  await bot(`/channels/${postChannel(a)}/messages/${a.discordMessageId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: next, allowed_mentions: { parse: [] } }),
  })
}

/** Applications posted before their post was recorded: find it in #membership by its first line. */
async function findPost(a: Application): Promise<string | null> {
  const res = await bot(`/channels/${MEMBERSHIP}/messages?limit=100`)
  if (!res?.ok) return null
  const messages = (await res.json()) as Array<{ id: string; content: string; author?: { bot?: boolean } }>
  return messages.find((m) => m.author?.bot && m.content.startsWith(`👋 **New membership application: ${a.name}**`))?.id ?? null
}

/**
 * Turn ✅ reactions on the applications' posts into vouches: one Nostr vouch signed by
 * the site on behalf of each member who reacted and holds tokens (others are
 * ignored), withdrawn (NIP-09) if they remove their reaction before the
 * application is approved. Then approve whatever reached three vouches.
 */
export async function syncReactionVouches(): Promise<void> {
  const site = siteIdentity()
  if (!site || !isDiscordConfigured()) return
  const pending = (await listApplications()).filter((a) => a.status === "pending")
  if (!pending.length) return
  const events = await queryRelays({ kinds: [KIND_COMMENT], authors: [site.pubkey], "#I": pending.map((a) => applicationUri(a.id)), "#t": ["on-behalf"], limit: 1000 }, 4000)
  for (let a of pending) {
    if (!a.discordMessageId) {
      const found = await findPost(a)
      if (!found) continue
      a = { ...a, discordMessageId: found, discordChannelId: MEMBERSHIP }
      await saveApplication(a)
      await addVouchReaction(MEMBERSHIP, found)
    }
    const reacted = await reactors(postChannel(a), a.discordMessageId!)
    const mine = events.filter((e) => e.tags.some((t) => t[0] === "I" && t[1] === applicationUri(a.id)))
    const recorded = new Map(mine.map((e) => [e.tags.find((t) => t[0] === "discord")?.[1], e]))
    let changed = false
    for (const r of reacted) {
      if (recorded.has(r.id) || !(await hasTokens(r.id))) continue
      await publishAsSite(buildVouch(a.id, a.name, COMMUNITY, site.pubkey, new Date(), { discordId: r.id, name: r.name }))
      changed = true
    }
    const still = new Set(reacted.map((r) => r.id))
    for (const [discordId, e] of recorded) {
      if (discordId && !still.has(discordId)) {
        await publishAsSite({ kind: 5, created_at: Math.floor(Date.now() / 1000), tags: [["e", e.id], ["k", String(KIND_COMMENT)]], content: "Reaction removed on Discord" })
        changed = true
      }
    }
    if (changed) await approveIfVouched(a.id)
    // Vouches from the website, and posts from before the line existed.
    else await updateVouchLine(a, (await loadVouchers([a.id])).get(a.id) ?? []).catch(() => {})
  }
}

// ── emails ──────────────────────────────────────────────────────────────────

async function sendEmail(to: string, name: string, email: { subject: string; html: string; text: string }, cc = true): Promise<string> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error("RESEND_API_KEY is not set")
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromSite(), to: [formatAddress(name, to)], ...(cc ? { cc: [HELLO] } : {}), reply_to: [HELLO], ...email }),
  })
  const body = (await res.json().catch(() => ({}))) as { id?: string }
  if (!res.ok) throw new Error(`Resend ${res.status}: ${JSON.stringify(body).slice(0, 200)}`)
  return body.id || ""
}

export const sendReceived = (a: Application) => sendEmail(a.email, a.name, buildReceivedEmail(a))
export const sendAccepted = (a: Application, vouchers: Array<{ name: string }>) => sendEmail(a.email, a.name, buildAcceptedEmail(a, vouchers, paymentUrlFor(a)))
export const sendPaymentReminder = async (a: Application, vouchers: Array<{ name: string }>, opts: { message?: string; to?: { email: string; name: string } } = {}) => {
  const { readMembers } = await import("./member-plan")
  const { memberOverview } = await import("./member-overview")
  const members = readMembers()
  const email = buildPaymentReminderEmail(a, vouchers, opts.message, members ? memberOverview(members) : null)
  // A test goes to the steward only, marked as such, without hello@ in cc.
  return opts.to ? sendEmail(opts.to.email, opts.to.name, { ...email, subject: `[Test] ${email.subject}` }, false) : sendEmail(a.email, a.name, email)
}
export const sendOnboarding = (a: Pick<Application, "id" | "email" | "name" | "type">) =>
  sendEmail(a.email, a.name, buildWelcomeEmail({ name: a.type === "individual" ? a.name.split(" ")[0] : a.name, email: a.email, organisation: a.type === "organisation", claimUrl: claimUrl(a.id) }))

// ── after paying: log in with Discord, get the member role ─────────────────

const claimSig = (id: string) => createHmac("sha256", process.env.AUTH_SECRET || "").update(`membership-claim:${id}`).digest("base64url").slice(0, 22)
/** The link in the onboarding email: the welcome page, for this application only. */
export const claimUrl = (id: string) => `https://commonshub.brussels/membership/welcome?t=${encodeURIComponent(`${id}.${claimSig(id)}`)}`
/** The application a claim token is for, or null. */
export function verifyClaim(t: string | null | undefined): string | null {
  const m = t?.match(/^([\w-]{6,40})\.([\w-]{22})$/)
  if (!m || !process.env.AUTH_SECRET) return null
  const a = Buffer.from(claimSig(m[1]))
  const b = Buffer.from(m[2])
  return a.length === b.length && timingSafeEqual(a, b) ? m[1] : null
}

/** Someone paid the membership without applying first: they become an application, already a member. */
export async function applicationFromPayment(p: { name?: string | null; email: string; sessionId: string; type?: Application["type"] }): Promise<Application> {
  const a: Application = {
    id: randomBytes(6).toString("base64url"),
    submittedAt: new Date().toISOString(),
    type: p.type ?? "individual",
    name: (p.name || p.email.split("@")[0]).replace(/[\n<>]/g, " ").trim().slice(0, 120),
    email: p.email.toLowerCase(),
    needs: [],
    status: "approved",
    approvedAt: new Date().toISOString(),
    source: "payment",
  }
  await saveApplication(a)
  return a
}

const MEMBER_ROLE = settings.discord.roles.member
const GUILD = settings.discord.guildId

/**
 * A paid member logged in with Discord: give them the member role (adding
 * them to the server first if needed). An application is claimed by one
 * Discord account only.
 */
export async function claimMemberRole(id: string, user: { discordId: string; name: string; accessToken?: string }): Promise<{ ok: true; already: boolean } | { ok: false; error: string; status: number; relogin?: boolean }> {
  const a = await getApplication(id)
  if (!a) return { ok: false, error: "We can't find this membership. Reply to the onboarding email and we'll sort it out.", status: 404 }
  if (a.status !== "member") return { ok: false, error: "We haven't received the payment yet. It can take a minute: try again shortly.", status: 409 }
  if (a.discordId && a.discordId !== user.discordId) return { ok: false, error: "This membership is already linked to another Discord account. Reply to the onboarding email if that's a mistake.", status: 409 }
  if (!isDiscordConfigured()) return { ok: false, error: "Discord is not available right now, please try again later.", status: 503 }
  const granted = await grantGuildRole(GUILD, user.discordId, MEMBER_ROLE, user.accessToken)
  if (granted === "not-in-server") return { ok: false, error: "You're not in our Discord server yet: log in with Discord once more and allow us to add you.", status: 409, relogin: true }
  if (granted !== "granted") return { ok: false, error: "We couldn't give you the member role. A steward has been told and will do it by hand.", status: 502 }
  forgetRoles(user.discordId)
  const already = a.discordId === user.discordId
  if (!already) {
    await saveApplication({ ...a, discordId: user.discordId })
    sendMessage(MEMBERSHIP, `🔑 <@${user.discordId}> (${a.name}) logged in after paying and got the member role. Welcome!`).catch(() => {})
  }
  return { ok: true, already }
}


/**
 * Approve an application once enough members with tokens vouched; tell them
 * and the community. Returns the vouchers. Called after every vouch, from the
 * website or a ✅ on Discord, it also updates who vouched on the post.
 */
const approving = new Set<string>()
export async function approveIfVouched(id: string): Promise<{ status: Application["status"]; vouchers: Array<{ name: string }> } | null> {
  const a = await getApplication(id)
  if (!a) return null
  const vouchers = (await loadVouchers([id])).get(id) ?? []
  if (a.status === "pending" && isDiscordConfigured()) await updateVouchLine(a, vouchers).catch((error) => console.error("[membership] could not show the vouches on Discord:", error))
  if (a.status !== "pending" || vouchers.length < VOUCHES_NEEDED || approving.has(id)) return { status: a.status, vouchers }
  approving.add(id)
  try {
    const approved: Application = { ...a, status: "approved", approvedAt: new Date().toISOString(), vouchers: vouchers.map(({ discordId, name }) => ({ discordId, name })) }
    // Paid before being accepted: the welcome email (logged by onboardPaid), not the acceptance.
    await saveApplication(a.paidAt ? approved : withEmail(approved, "accepted"))
    // Paid before being accepted (a bank transfer): onboard them rather than ask them to pay.
    const paid = !!a.paidAt
    if (paid) await onboardPaid(id, a.paidOrderId ? { via: "bank transfer", orderId: a.paidOrderId, amount: 0, at: Date.parse(a.paidAt!) } : { via: "card" })
    else await sendAccepted(approved, vouchers)
    if (isDiscordConfigured()) {
      sendMessage(MEMBERSHIP, `✅ **${a.name}**'s membership application was approved: ${vouchers.map((v) => `<@${v.discordId}>`).join(", ")} vouched. ${paid ? "They had already paid, so they got the onboarding email." : "They got the payment link."}`).catch(() => {})
      for (const v of vouchers) sendDirectMessage(v.discordId, `✅ ${a.name} was accepted as a member, thanks to your vouch. Say hi when you see them at the hub!`).catch(() => {})
    }
    return { status: "approved", vouchers }
  } finally {
    approving.delete(id)
  }
}

/** How a membership was paid: by card (Stripe), a bank transfer we matched, or marked paid by a steward. */
export type PaidHow = { via: "card" } | { via: "bank transfer"; orderId: string; amount: number; at: number } | { via: "marked"; by: string }

const paidLine = (a: Application, how: PaidHow) =>
  how.via === "bank transfer"
    ? `🎉 **${a.name}** paid their membership by bank transfer${how.amount ? ` (€${how.amount})` : ""} and got the onboarding email. Welcome!`
    : how.via === "marked"
      ? `🎉 **${a.name}**'s membership was marked as paid by ${how.by}, and they got the onboarding email. Welcome!`
      : `🎉 **${a.name}** paid their membership and got the onboarding email. Welcome!`

/** A paid application: send the onboarding email (once) and mark them a member. */
const onboarding = new Set<string>()
export async function onboardPaid(id: string, how: PaidHow = { via: "card" }): Promise<boolean> {
  if (onboarding.has(id)) return false
  onboarding.add(id)
  try {
    const a = await getApplication(id)
    if (!a || a.status === "member") return false
    await sendOnboarding(a)
    await saveApplication({
      ...withEmail(a, "welcome"),
      status: "member",
      paidAt: how.via === "bank transfer" ? new Date(how.at).toISOString() : (a.paidAt ?? new Date().toISOString()),
      paidVia: how.via,
      ...(how.via === "bank transfer" ? { paidOrderId: how.orderId } : {}),
    })
    if (isDiscordConfigured()) sendMessage(MEMBERSHIP, `${paidLine(a, how)} ([pending applications](<${PENDING_URL}>))`).catch(() => {})
    return true
  } finally {
    onboarding.delete(id)
  }
}

/**
 * Bank transfers whose message is "Membership <application id>" (the
 * transfer page from the acceptance email): an accepted application is
 * onboarded, like after a card payment. One that arrives before the
 * vouches is noted (paidAt), and the applicant is onboarded instead of
 * getting the payment link once they're accepted. Only transfers of the
 * last 60 days are looked at.
 */
let matching = false
export async function onboardTransfers(now = Date.now()): Promise<string[]> {
  if (matching) return []
  matching = true
  try {
    const { moneriumOrders, HUB_ADDRESSES } = await import("./donate-today")
    const { membershipTransfers, applicationFor } = await import("./membership-transfers")
    const transfers = membershipTransfers(await moneriumOrders(), HUB_ADDRESSES).filter((t) => t.at > now - 60 * 86_400_000)
    if (transfers.length === 0) return []
    const applications = await listApplications()
    const done: string[] = []
    for (const t of transfers) {
      const a = applicationFor(t.ref, applications)
      if (!a || a.status === "member") continue
      if (a.status === "approved") {
        if (await onboardPaid(a.id, { via: "bank transfer", orderId: t.orderId, amount: t.amount, at: t.at })) done.push(a.id)
      } else if (!a.paidAt) {
        await saveApplication({ ...a, paidAt: new Date(t.at).toISOString(), paidVia: "bank transfer", paidOrderId: t.orderId })
        a.paidAt = new Date(t.at).toISOString()
        if (isDiscordConfigured()) sendMessage(MEMBERSHIP, `💶 **${a.name}** paid their membership by bank transfer (€${t.amount}) before being accepted: they'll get the onboarding email once vouched. ([pending applications](<${PENDING_URL}>))`).catch(() => {})
      }
    }
    return done
  } finally {
    matching = false
  }
}

/**
 * A steward sends the reminder to pay from /members/pending, with their own message. A test goes
 * to the steward; the real one to the applicant, noted on the application and in #membership.
 */
export async function remindToPay(id: string, opts: { message?: string; by: string; test?: { email: string; name: string } }): Promise<{ ok: true; remindedAt?: string } | { ok: false; error: string; status: number }> {
  const a = await getApplication(id)
  if (!a) return { ok: false, error: "No such application", status: 404 }
  if (a.status !== "approved") return { ok: false, error: a.status === "member" ? "They already paid." : "They haven't been accepted yet.", status: 409 }
  const vouchers = a.vouchers ?? []
  if (opts.test) {
    await sendPaymentReminder(a, vouchers, { message: opts.message, to: opts.test })
    return { ok: true }
  }
  await sendPaymentReminder(a, vouchers, { message: opts.message })
  const remindedAt = new Date().toISOString()
  await saveApplication({ ...withEmail(a, "payment-reminder", opts.by, remindedAt), remindedAt })
  if (isDiscordConfigured()) sendMessage(MEMBERSHIP, `📨 ${opts.by} sent **${a.name}** a reminder to pay their membership. ([pending applications](<${PENDING_URL}>))`).catch(() => {})
  return { ok: true, remindedAt }
}

/**
 * Accepted at least a week ago and still not paid: who gets the one reminder to pay. Not those who
 * already have a running membership with that address (paid another way: bank transfer, the
 * dashboard), nor anyone reminded before.
 */
export async function dueReminders(now = new Date()): Promise<Application[]> {
  const { findPlan } = await import("./member-plan")
  const cutoff = now.getTime() - PAYMENT_REMINDER_DAYS * 86_400_000
  const due: Application[] = []
  for (const a of await listApplications()) {
    if (a.status !== "approved" || a.remindedAt || a.paidAt || !a.approvedAt || Date.parse(a.approvedAt) > cutoff) continue
    const { plan } = await findPlan({ email: a.email }).catch(() => ({ plan: null }))
    if (plan && ["active", "grace", "trialing", "past_due"].includes(plan.status)) continue
    due.push(a)
  }
  return due
}

/** Send the reminders that are due (daytime in Brussels only), marking each so it goes once. */
let reminding = false
export async function remindUnpaid(now = new Date()): Promise<string[]> {
  const hour = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Brussels", hour: "2-digit", hour12: false }))
  if (reminding || hour < 9 || hour >= 19) return []
  reminding = true
  const sent: string[] = []
  try {
    for (const a of await dueReminders(now)) {
      // Marked first: a failed send is logged, never repeated in a loop.
      await saveApplication({ ...a, remindedAt: now.toISOString() })
      const vouchers = a.vouchers?.length ? a.vouchers : ((await loadVouchers([a.id])).get(a.id) ?? [])
      try {
        await sendPaymentReminder(a, vouchers)
        sent.push(a.id)
        if (isDiscordConfigured()) sendMessage(MEMBERSHIP, `📬 Sent **${a.name}** a reminder to pay their membership (accepted ${a.approvedAt!.slice(0, 10)}, vouched by ${vouchers.map((v) => v.name).join(", ") || "nobody on record"}).`).catch(() => {})
      } catch (error) {
        console.error(`[membership] payment reminder for ${a.id} failed:`, error)
      }
    }
  } finally {
    reminding = false
  }
  return sent
}

// ── two weeks after applying, short of vouches: come and meet us ───────────

/** The public events of the next two weeks, for the invitation (not the potluck: it has its own line). */
export async function eventsForInvitation(now = new Date()): Promise<Array<{ name: string; startAt: string; url: string }>> {
  const { loadUpcomingEvents } = await import("./upcoming-events")
  const until = now.getTime() + VOUCH_REMINDER_EVENTS_DAYS * 86_400_000
  return loadUpcomingEvents(now, VOUCH_REMINDER_EVENTS_DAYS + 1)
    .filter((e) => e.url && !/potluck/i.test(e.name) && Date.parse(e.start_at) <= until)
    .slice(0, 8)
    .map((e) => ({ name: e.name, startAt: e.start_at, url: e.url }))
}

/**
 * The invitation, with the members who already vouched in cc: the bot finds their addresses and
 * sends it (lib/token-bot.ts mailWithMembersInCc), so the website never sees them. A test (`to`)
 * goes to that address only: the email reads as if the members were in cc, nobody else gets it.
 */
export async function sendVouchReminder(a: Application, vouchers: Array<{ discordId: string; name: string }>, opts: { now?: Date; to?: { email: string; name: string } } = {}): Promise<{ id: string; cc: string[] }> {
  const { mailWithMembersInCc, reachableMembers } = await import("./token-bot")
  const now = opts.now ?? new Date()
  const ids = vouchers.map((v) => v.discordId).filter((id) => /^\d{5,25}$/.test(id))
  const reachable = new Set(opts.to ? [] : await reachableMembers(ids).catch(() => [] as string[]))
  const email = buildVouchReminderEmail(a, vouchers.map((v) => ({ name: v.name, cc: opts.to ? true : reachable.has(v.discordId) })), await eventsForInvitation(now).catch(() => []), now)
  const r = await mailWithMembersInCc({ to: opts.to ?? { email: a.email, name: a.name }, ccDiscordIds: [...reachable], ...email })
  return { id: r.id ?? "", cc: r.cc ?? [] }
}

/** Applied at least two weeks ago, still pending (short of vouches), not invited yet. */
export async function dueVouchReminders(now = new Date()): Promise<Application[]> {
  const cutoff = now.getTime() - VOUCH_REMINDER_DAYS * 86_400_000
  return (await listApplications()).filter((a) => a.status === "pending" && !a.vouchRemindedAt && !a.paidAt && Date.parse(a.submittedAt) <= cutoff)
}

/** Send the invitations that are due (daytime in Brussels only), marking each so it goes once. */
let inviting = false
export async function remindVouches(now = new Date()): Promise<string[]> {
  const hour = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Brussels", hour: "2-digit", hour12: false }))
  if (inviting || hour < 9 || hour >= 19) return []
  inviting = true
  const sent: string[] = []
  try {
    const due = await dueVouchReminders(now)
    const vouched = await loadVouchers(due.map((a) => a.id))
    for (const a of due) {
      const vouchers = vouched.get(a.id) ?? []
      if (vouchers.length >= VOUCHES_NEEDED) continue
      // Marked first: a failed send is logged, never repeated in a loop.
      await saveApplication({ ...a, vouchRemindedAt: now.toISOString() })
      try {
        const { cc } = await sendVouchReminder(a, vouchers, { now })
        sent.push(a.id)
        const names = vouchers.map((v) => `${v.name}${cc.includes(v.discordId) ? " (cc)" : ""}`).join(", ")
        if (isDiscordConfigured()) sendMessage(MEMBERSHIP, `📬 Invited **${a.name}** to come and meet us (applied ${a.submittedAt.slice(0, 10)}, ${vouchers.length}/${VOUCHES_NEEDED} vouches${names ? `: ${names}` : ""}).`).catch(() => {})
      } catch (error) {
        console.error(`[membership] vouch reminder for ${a.id} failed:`, error)
      }
    }
  } finally {
    inviting = false
  }
  return sent
}

export { COMMUNITY }
