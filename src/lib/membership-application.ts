/**
 * Membership applications, from /membership to a paying member:
 *
 *   1. someone applies on /membership: they get an email (cc hello@) saying
 *      the application is pending and that they are welcome at the Friday
 *      potluck meanwhile;
 *   2. members with tokens vouch for them on /members/pending (a Nostr
 *      comment signed with the member's own key, see buildVouch);
 *   3. at three vouchers the application is approved: an email lists who
 *      vouched and gives the payment link;
 *   4. once they pay, the welcome (onboarding) email follows
 *      (lib/membership-welcome.ts), sent from the Stripe webhook.
 *
 * Pure: the shapes, the checks and the emails. The store (encrypted on the
 * community relays) is lib/membership-applications-store.ts.
 */

import { emailFooter } from "./email-footer"
import type { MemberOverview } from "./member-overview"
import { buildComment, type Community, type MemberLink, type SignedLike, type Template } from "./nostr-conventions"

export const VOUCHES_NEEDED = 3
/** Reacting with this on the application's post in #membership is a vouch. */
export const VOUCH_EMOJI = "✅"
/** Individuals choose what they pay each month: solidarity, regular (the default) or support. */
export const MONTHLY_PRICES = [
  { amount: 10, label: "Solidarity" },
  { amount: 15, label: "Regular" },
  { amount: 20, label: "Support" },
] as const
export type MonthlyPrice = (typeof MONTHLY_PRICES)[number]["amount"]
/** Or a year by bank transfer: ten months' worth (two months free). */
export const YEARLY_PRICES = MONTHLY_PRICES.map((p) => ({ amount: p.amount * 10, label: p.label }))
/** The page with the bank details for a year's membership, tied to the application by its opaque id (no name or email in the link). */
export const yearlyPayUrl = (amount: number, applicationId?: string) => `${SITE}/membership/pay/${amount}${applicationId ? `?ref=${encodeURIComponent(applicationId)}` : ""}`
export const DEFAULT_MONTHLY: MonthlyPrice = 15
/**
 * Or ten years, paid once: a hundred months' worth, at the same three levels.
 * lib/membership-ten-years.ts has the rest; kept here so this module stays free of server imports.
 */
export const TEN_YEARS_PRICES = MONTHLY_PRICES.map((p) => ({ amount: p.amount * 100, label: p.label }))
export const DEFAULT_TEN_YEARS = DEFAULT_MONTHLY * 100
/** "€1,000, €1,500 or €2,000" */
export const TEN_YEARS_RANGE = ((all) => `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`)(TEN_YEARS_PRICES.map((p) => `€${p.amount.toLocaleString("en-GB")}`))
/** The ten-year page, on one amount when given (a valid one), tied to the application by its opaque id. */
export const tenYearsPayUrl = (amount?: number, applicationId?: string) => {
  const q = new URLSearchParams()
  if (amount && TEN_YEARS_PRICES.some((p) => p.amount === amount)) q.set("amount", String(amount))
  if (applicationId) q.set("ref", applicationId)
  const s = q.toString()
  return `${SITE}/membership/ten-years${s ? `?${s}` : ""}`
}

/**
 * The membership's Stripe payment links, each with its id: a checkout on any
 * of them is a membership, and they all lead to the same emails (accepted,
 * then onboarding once paid) and the same welcome page.
 */
export const PAYMENT_LINKS = {
  individual10: { url: "https://buy.stripe.com/00g9C7dFH8EI07eaEJ", id: "plink_1PjHtRFAhaWeDyow3NXAwNW0" },
  individual15: { url: "https://buy.stripe.com/5kQdR92CwbSMc719i9eUU0i", id: "plink_1SYRa8FAhaWeDyowP8xQhIOq" },
  individual20: { url: "https://buy.stripe.com/00wbJ14KE8GA9YT51TeUU0j", id: "plink_1SYRb4FAhaWeDyowNZRe1eI3" },
  community: { url: "https://buy.stripe.com/5kA4hNbxz4os2fm3cl", id: "plink_1PjIOoFAhaWeDyow9KVEHSWN" },
  organisation: { url: "https://buy.stripe.com/7sY14ngtm7Cw1sn3XPeUU0l", id: "plink_1USHnBFAhaWeDyowEoNWZlOg" },
} as const
export const isMembershipLink = (id: unknown) => Object.values(PAYMENT_LINKS).some((l) => l.id === id)
/** Who pays on a link without having applied: an organisation on its link, else an individual. */
export const typeOfLink = (id: unknown): MemberType => (id === PAYMENT_LINKS.organisation.id ? "organisation" : id === PAYMENT_LINKS.community.id ? "community" : "individual")
export const SITE = "https://commonshub.brussels"
export const POTLUCK_URL = `${SITE}/potluck`
export const PENDING_URL = `${SITE}/members/pending`
export const HELLO = "hello@commonshub.brussels"

export type MemberType = "individual" | "community" | "organisation"
export type ApplicationStatus = "pending" | "approved" | "member"

export type EmailKind = "received" | "accepted" | "payment-reminder" | "vouch-reminder" | "welcome"
/** An email sent to an applicant: which one, when, and the steward who sent it by hand. */
export type SentEmail = { kind: EmailKind; at: string; by?: string }

export const EMAIL_LABELS: Record<EmailKind, string> = {
  received: "Application received",
  accepted: "Accepted, with the payment link",
  "payment-reminder": "Reminder to pay",
  "vouch-reminder": "Invitation to come and meet us",
  welcome: "Welcome email",
}

/** The application with one more email in its log. */
export const withEmail = <T extends Pick<Application, "emails">>(a: T, kind: EmailKind, by?: string, at = new Date().toISOString()): T => ({ ...a, emails: [...(a.emails ?? []), { kind, at, ...(by ? { by } : {}) }] })

/**
 * Every email an applicant got, oldest first: the ones logged, and, for the kinds not logged
 * (sent before the log existed), what the application's dates tell: the confirmation when they
 * applied with the form, the acceptance (not when they'd already paid), the reminders, the welcome.
 */
export function emailTimeline(a: Pick<Application, "emails" | "source" | "status" | "submittedAt" | "approvedAt" | "paidAt" | "remindedAt" | "vouchRemindedAt">): SentEmail[] {
  const logged = a.emails ?? []
  const has = new Set(logged.map((e) => e.kind))
  const derived: SentEmail[] = []
  const add = (kind: EmailKind, at: string | undefined) => at && !has.has(kind) && derived.push({ kind, at })
  if (a.source !== "payment") add("received", a.submittedAt)
  if (a.source !== "payment" && a.status !== "pending" && a.approvedAt && !(a.paidAt && Date.parse(a.paidAt) <= Date.parse(a.approvedAt))) add("accepted", a.approvedAt)
  add("vouch-reminder", a.vouchRemindedAt)
  add("payment-reminder", a.remindedAt)
  if (a.status === "member") add("welcome", a.paidAt)
  return [...logged, ...derived].sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
}

export interface Application {
  id: string
  submittedAt: string
  type: MemberType
  name: string
  email: string
  website?: string
  people?: string
  needs: string[]
  contribute?: string
  heardFrom?: string
  whoYouKnow?: string
  /** Members they know, picked from the community's Discord (pinged in #membership). */
  knows?: Array<{ discordId: string; name: string }>
  notes?: string
  /** What an individual chose to pay each month. Applications from before the choice have none: they pay €10. */
  monthly?: MonthlyPrice
  /** Their Discord account, once they logged in after paying (and got the member role). */
  discordId?: string
  /** The post in #membership (members vouch there by reacting with VOUCH_EMOJI). */
  discordMessageId?: string
  /** Its channel: #membership; posts from before it had one are in #requests. */
  discordChannelId?: string
  /** How the application started: the form, or a payment without one. */
  source?: "form" | "payment"
  status: ApplicationStatus
  /** Who vouched, when approved (names as on Discord). */
  vouchers?: Array<{ discordId: string; name: string }>
  approvedAt?: string
  paidAt?: string
  /** How it was paid: by card (Stripe), a bank transfer matched by its message, or marked paid by a steward. */
  paidVia?: "card" | "bank transfer" | "marked"
  /** The Monerium order of the bank transfer that paid it. */
  paidOrderId?: string
  /** The emails we sent them (from December 2026; older ones are known from the dates above, see emailTimeline). */
  emails?: SentEmail[]
  /** When we sent the reminder to pay (once, a week after they were accepted). */
  remindedAt?: string
  /** When we invited them to come and meet members (once, two weeks after applying, still short of vouches). */
  vouchRemindedAt?: string
}

/** What members see on /members/pending: everything but the email address and what they chose to pay. */
export type PublicApplication = Omit<Application, "email" | "monthly">
export const withoutEmail = ({ email: _email, monthly: _monthly, ...rest }: Application): PublicApplication => rest

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "")
export const isEmail = (s: string) => s.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(s)

/** An application from the form, checked; or an error to show. */
// ── spam ────────────────────────────────────────────────────────────────────

/** Faster than anyone fills in the form. */
export const MIN_FILL_MS = 3000

/**
 * A name like "nntmgkmPCwTxURdm": one long word of letters, capitals in
 * the middle, and either a long run of consonants or hardly any vowels.
 * "TheCommonsHub", "ImpactHubBXL" or "Schwarzschild" stay people.
 */
export function isGibberishName(name: string): boolean {
  const s = name.trim()
  if (s.length < 10 || !/^[a-z]+$/i.test(s)) return false
  if ((s.slice(1).match(/[A-Z]/g) ?? []).length < 2 || !/[a-z]/.test(s)) return false
  const vowels = (s.match(/[aeiouy]/gi) ?? []).length
  const longestConsonants = Math.max(0, ...(s.match(/[^aeiouy]+/gi) ?? []).map((r) => r.length))
  return longestConsonants >= 5 || vowels / s.length < 0.2
}

/**
 * Why a submission looks like a bot, or null: the hidden "homepage" field
 * filled in (people never see it), sent within MIN_FILL_MS of the form
 * appearing (or without saying when, as a script posting straight here
 * does), or a gibberish name. The route answers bots as if all went well.
 */
export function spamReason(body: Record<string, unknown>): string | null {
  if (typeof body.homepage === "string" && body.homepage.trim()) return "trap field filled"
  const elapsed = typeof body.elapsedMs === "number" ? body.elapsedMs : NaN
  if (!(elapsed >= MIN_FILL_MS)) return Number.isFinite(elapsed) ? `sent after ${Math.round(elapsed)}ms` : "no fill time"
  if (typeof body.name === "string" && isGibberishName(body.name)) return "gibberish name"
  return null
}

export function parseApplication(body: Record<string, unknown>, id: string, now = new Date()): Application | { error: string } {
  const type: MemberType = body.type === "community" || body.type === "organisation" ? body.type : "individual"
  const name = text(body.name, 120).replace(/[\n<>]/g, " ")
  const email = text(body.email, 200).toLowerCase()
  if (!name) return { error: "Please tell us your name" }
  if (!isEmail(email)) return { error: "Please enter a valid email address" }
  const needs = Array.isArray(body.needs) ? body.needs.map((n) => text(n, 120)).filter(Boolean).slice(0, 12) : []
  const optional = (k: string, max = 2000) => text(body[k], max) || undefined
  const knows = (Array.isArray(body.knows) ? body.knows : [])
    .map((k) => (k && typeof k === "object" ? (k as Record<string, unknown>) : {}))
    .filter((k) => typeof k.id === "string" && /^\d{5,25}$/.test(k.id))
    .map((k) => ({ discordId: k.id as string, name: text(k.name, 80).replace(/[\n<>@]/g, "") || "a member" }))
    .filter((k, i, all) => all.findIndex((x) => x.discordId === k.discordId) === i)
    .slice(0, 10)
  return {
    id,
    submittedAt: now.toISOString(),
    type,
    name,
    email,
    ...(type !== "individual" ? { website: optional("website", 300), people: optional("people", 20) } : {}),
    needs,
    contribute: optional("contribute"),
    heardFrom: optional("heardFrom", 1000),
    whoYouKnow: optional("whoYouKnow", 1000),
    ...(knows.length ? { knows } : {}),
    notes: optional("notes"),
    ...(type === "individual" ? { monthly: MONTHLY_PRICES.find((p) => p.amount === Number(body.monthly))?.amount ?? DEFAULT_MONTHLY } : {}),
    status: "pending",
    source: "form",
  }
}

// ── vouching ────────────────────────────────────────────────────────────────

const VOUCH_LINE = /\n\n\*\*Vouched \(\d+ of \d+\):\*\*[^\n]*$/

/**
 * The application's post in #membership, with a last line saying who vouched
 * so far, however they did it (a ✅ there or the button on the website):
 * the two are the same vouch, and both show on Discord. Without vouchers the
 * line goes away.
 */
export function withVouchLine(content: string, vouchers: Array<{ discordId: string }>, needed = VOUCHES_NEEDED): string {
  const line = vouchers.length ? `\n\n**Vouched (${vouchers.length} of ${needed}):** ${vouchers.map((v) => `<@${v.discordId}>`).join(" ")}` : ""
  const base = content.replace(VOUCH_LINE, "")
  return base.slice(0, 2000 - line.length) + line
}

/** What a vouch is about: the application, as a NIP-73 web id. */
export const applicationUri = (id: string) => `${PENDING_URL}#${id}`

/**
 * A vouch: a NIP-22 comment on the application, tagged `vouch`, signed by the
 * member's own key, or by the site on behalf of a member who reacted on
 * Discord (`onBehalf`: their Discord id and name, tagged `on-behalf`).
 */
export function buildVouch(id: string, name: string, community: Community, sitePubkey: string, now = new Date(), onBehalf?: { discordId: string; name: string }): Template {
  const comment = buildComment(applicationUri(id), "web", `${onBehalf ? `${onBehalf.name} vouches` : "I vouch"} for ${name}.`, community, sitePubkey, now)
  return {
    ...comment,
    tags: [...comment.tags, ["t", "vouch"], ...(onBehalf ? [["discord", onBehalf.discordId], ["name", onBehalf.name], ["t", "on-behalf"], ["via", "discord-reaction"]] : [])],
  }
}

const tagOf = (e: SignedLike, name: string) => e.tags.find((t) => t[0] === name)?.[1]

/**
 * The Discord members behind these vouches, whose tokens decide whether they count: the members
 * whose own keys signed them (attested), and those the site vouched for after a ✅ on Discord.
 */
export function voucherDiscordIds(events: SignedLike[], links: MemberLink[], sitePubkey?: string): string[] {
  const authors = new Set(events.map((e) => e.pubkey))
  const signed = links.filter((l) => l.keys.some((k) => authors.has(k))).map((l) => l.discordId)
  const onBehalf = sitePubkey ? events.filter((e) => e.pubkey === sitePubkey).map((e) => tagOf(e, "discord")).filter((d): d is string => !!d) : []
  return [...new Set([...signed, ...onBehalf])]
}

/**
 * Who vouched for an application: one per Discord member (their keys are
 * attested by the site), oldest first, only members who hold tokens.
 */
export function vouchersOf(events: SignedLike[], id: string, links: MemberLink[], hasTokens: (discordId: string) => boolean, sitePubkey?: string): Array<{ discordId: string; name: string; at: string }> {
  const byKey = new Map<string, MemberLink>()
  for (const l of links) for (const k of l.keys) byKey.set(k, l)
  // A vouch the site signed for a member who reacted on Discord names them in its tags.
  const onBehalf = (e: SignedLike): MemberLink | undefined => {
    const discordId = e.pubkey === sitePubkey ? tagOf(e, "discord") : undefined
    return discordId ? { discordId, name: tagOf(e, "name"), keys: [], roles: [] } : undefined
  }
  const out = new Map<string, { discordId: string; name: string; at: string }>()
  for (const e of [...events].sort((a, b) => a.created_at - b.created_at)) {
    if (tagOf(e, "I") !== applicationUri(id) || !e.tags.some((t) => t[0] === "t" && t[1] === "vouch")) continue
    const link = onBehalf(e) ?? byKey.get(e.pubkey)
    if (!link || out.has(link.discordId) || !hasTokens(link.discordId)) continue
    out.set(link.discordId, { discordId: link.discordId, name: link.name || "A member", at: new Date(e.created_at * 1000).toISOString() })
  }
  return [...out.values()]
}

// ── emails ──────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const ADDRESS = "Rue de la Madeleine 51, 1000 Brussels"
const firstName = (a: Pick<Application, "name" | "type">) => (a.type === "individual" ? a.name.split(" ")[0] : a.name)

/** A block of the email: a paragraph, a heading, a list, or a button. */
type Box = { amount: string; label: string; href: string; selected?: boolean }
type Block = { p: string } | { h: string } | { ul: string[] } | { button: string; href: string } | { link: string; href: string; before?: string; after?: string } | { boxes: Box[]; title: string } | { events: Array<{ when: string; name: string; href: string }> }

/** A row of amounts to pick from, like on the website: each box is a link, the chosen one highlighted. */
const boxesHtml = (b: { boxes: Box[]; title: string }) =>
  `<p style="margin:20px 0 8px;font-weight:600">${esc(b.title)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin:0 0 12px"><tr>${b.boxes
    .map(
      (x, i) =>
        `${i ? '<td width="3%" style="font-size:0">&nbsp;</td>' : ""}<td width="${Math.floor((100 - 3 * (b.boxes.length - 1)) / b.boxes.length)}%" align="center" style="border:2px solid ${x.selected ? "#d9442b" : "#eaded9"};background:${x.selected ? "#fdece8" : "#ffffff"};border-radius:12px"><a href="${esc(x.href)}" style="display:block;padding:12px 4px;color:#001309;text-decoration:none"><span style="display:block;font-size:20px;font-weight:700">${esc(x.amount)}</span><span style="display:block;font-size:13px;color:${x.selected ? "#001309" : "#5d625e"};font-weight:${x.selected ? 700 : 400}">${esc(x.label)}</span></a></td>`,
    )
    .join("")}</tr></table>`

function render(subject: string, blocks: Block[]): { subject: string; html: string; text: string } {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;color:#001309;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:16px 16px 24px">
${blocks
  .map((b) =>
    "h" in b
      ? `<h2 style="font-size:17px;margin:24px 0 6px">${esc(b.h)}</h2>`
      : "ul" in b
        ? `<ul style="margin:0 0 12px;padding-left:20px">${b.ul.map((li) => `<li style="margin:0 0 6px">${esc(li)}</li>`).join("")}</ul>`
        : "button" in b
          ? `<p style="margin:20px 0"><a href="${esc(b.href)}" style="display:inline-block;background:#b83500;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(b.button)}</a></p>`
          : "boxes" in b
            ? boxesHtml(b)
          : "events" in b
            ? `<ul style="margin:0 0 12px;padding-left:20px">${b.events.map((e) => `<li style="margin:0 0 6px"><span style="color:#5d625e">${esc(e.when)}</span> · <a href="${esc(e.href)}" style="color:#b83500">${esc(e.name)}</a></li>`).join("")}</ul>`
          : "link" in b
            ? `<p style="margin:0 0 12px">${b.before ? `${esc(b.before)} ` : ""}<a href="${esc(b.href)}" style="color:#b83500">${esc(b.link)}</a>${b.after ? ` ${esc(b.after)}` : ""}</p>`
            : `<p style="margin:0 0 12px">${esc(b.p).replace(/\n/g, "<br>")}</p>`,
  )
  .join("\n")}
</td></tr>
<tr><td style="padding:16px;border-top:1px solid #eaded9">${emailFooter(ADDRESS, SITE)}</td></tr>
</table></td></tr></table>
</body></html>`
  const text = [
    ...blocks.flatMap((b) =>
      "h" in b ? ["", b.h.toUpperCase()] : "ul" in b ? b.ul.map((li) => `- ${li}`) : "button" in b ? [`${b.button}: ${b.href}`] : "boxes" in b ? ["", b.title, ...b.boxes.map((x) => `- ${x.amount} (${x.label})${x.selected ? ", your choice" : ""}: ${x.href}`), ""] : "events" in b ? [...b.events.map((e) => `- ${e.when}: ${e.name} (${e.href})`), ""] : "link" in b ? (b.after ? [`${b.before ? `${b.before} ` : ""}${b.link}${b.href.startsWith("mailto:") ? "" : ` (${b.href})`} ${b.after}`, ""] : [`${b.before ? `${b.before} ` : ""}${b.link}: ${b.href}`]) : [b.p, ""],
    ),
    "",
    `Commons Hub Brussels · ${ADDRESS} · ${SITE}`,
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
  return { subject, html, text }
}

/** Who they know at the hub: the members they picked, and any names typed. */
export const knownNames = (a: Pick<Application, "knows" | "whoYouKnow">) => [...(a.knows ?? []).map((k) => k.name), ...(a.whoYouKnow ? [a.whoYouKnow] : [])].join(", ")

/** The answers, as the applicant gave them, so they (and hello@, in cc) can read them back. */
function answers(a: Application): string[] {
  return [
    `Joining as: ${a.type}${a.type !== "individual" && a.people ? ` (${a.people} people)` : ""}`,
    `Membership: ${priceOf(a)}`,
    ...(a.website ? [`Website: ${a.website}`] : []),
    ...(a.needs.length ? [`How the community can help: ${a.needs.join("; ")}`] : []),
    ...(a.contribute ? [`What you can contribute: ${a.contribute}`] : []),
    ...(a.heardFrom ? [`How you heard about us: ${a.heardFrom}`] : []),
    ...(knownNames(a) ? [`Who you know at the hub: ${knownNames(a)}`] : []),
    ...(a.notes ? [`Anything else: ${a.notes}`] : []),
  ]
}

/** Right after applying: received, pending, we'll get back to you; come to the potluck meanwhile. */
export function buildReceivedEmail(a: Application): { subject: string; html: string; text: string } {
  return render(`Your membership application to the Commons Hub: ${a.name}`, [
    { p: `Hi ${firstName(a)},` },
    { p: "Thank you for applying to become a member of the Commons Hub Brussels! We've received your application." },
    { p: "Your application is pending. Members of the community will review it, and we'll get back to you as soon as possible." },
    { h: "In the meantime, come and meet us" },
    { p: "You're always welcome at our community potluck, every Friday from 12:30 to 13:30 at the hub. Bring something to share (or just yourself) and meet the people who make the hub: it's the best way to get to know us, and for us to get to know you." },
    { button: "About the Friday potluck", href: POTLUCK_URL },
    { p: `The hub is at ${ADDRESS}.` },
    { h: "What you told us" },
    { ul: answers(a) },
    { p: "Anything to add or correct? Just reply to this email." },
    { p: "Warm regards,\nThe Commons Hub Brussels community" },
  ])
}

/** Approved: who vouched, the payment link, and what comes after paying. */
export function buildAcceptedEmail(a: Application, vouchers: Array<{ name: string }>, paymentUrl: string): { subject: string; html: string; text: string } {
  const names = vouchers.map((v) => v.name)
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "members of the community")
  return render(`You've been accepted at the Commons Hub, ${firstName(a)}!`, [
    { p: `Hi ${firstName(a)},` },
    { p: `Good news: your membership application has been accepted! ${list} vouched for you.` },
    { p: "The last step is your membership fee. It's how we pay the rent and keep this common space open for everyone." },
    ...(a.type === "individual"
      ? [
          { p: `You chose ${priceOf(a)}. Everyone picks what they pay from their own income and situation, and you can change it anytime: log in on commonshub.brussels and open your membership.` },
          { button: `Pay €${a.monthly ?? 10} a month`, href: paymentUrl },
          { title: "Monthly, by card", boxes: MONTHLY_PRICES.map((p) => ({ amount: `€${p.amount}`, label: p.label, href: paymentUrlFor({ ...a, monthly: p.amount }), selected: p.amount === (a.monthly ?? 10) })) },
          { title: "Or the whole year, by bank transfer (two months free)", boxes: YEARLY_PRICES.map((p) => ({ amount: `€${p.amount}`, label: p.label, href: yearlyPayUrl(p.amount, a.id) })) },
          { title: "Or ten years at once, by card or bank transfer", boxes: TEN_YEARS_PRICES.map((p) => ({ amount: `€${p.amount.toLocaleString("en-GB")}`, label: p.label, href: tenYearsPayUrl(p.amount, a.id) })) },
        ]
      : [{ button: "Pay my membership", href: paymentUrl }]),
    { p: "As soon as you've paid, you'll receive the onboarding email: how to open the door, how to join the conversations on Discord, and your first steps in the community." },
    { p: "Questions? Just reply to this email. See you soon at the hub!" },
    { p: "The Commons Hub Brussels community" },
  ])
}

/** Days after the acceptance email before the one reminder to pay. */
export const PAYMENT_REMINDER_DAYS = 7

/**
 * A week after being accepted without paying: one short reminder. We couldn't find their payment;
 * the link to pay; if it's a mistake, reply and we fix it.
 */
/**
 * The reminder's whole message, which a steward can rewrite on /members/pending: hello, when they
 * were accepted and who vouched, who already pays (so they know they're not the only one), and how
 * to tell us it's a mistake. The email is this message, then the button to pay.
 */
export function paymentReminderMessage(a: Pick<Application, "approvedAt" | "name" | "type">, vouchers: Array<{ name: string }>, members?: MemberOverview | null): string {
  const names = vouchers.map((v) => v.name)
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]
  const accepted = a.approvedAt ? new Date(a.approvedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/Brussels" }) : null
  return [
    `Hi ${firstName(a)},`,
    `Your membership application was accepted${accepted ? ` on ${accepted}` : ""}${list ? ` (${list} vouched for you)` : ""}, but we couldn't find your membership payment.`,
    ...(members && members.total > 0 ? [joinLine(members)] : []),
    "If you already paid, or with another email address, just reply to this email and we'll fix it.",
  ].join("\n\n")
}

/** "Join the 54 individual members and 9 organisations who are already part of the community." */
export function joinLine(members: MemberOverview): string {
  const count = (organisation: boolean) => members.groups.filter((g) => g.organisation === organisation).reduce((n, g) => n + g.count, 0)
  const people = count(false)
  const orgs = count(true)
  const parts = [
    people ? `${people} individual ${people === 1 ? "member" : "members"}` : "",
    orgs ? `${orgs} ${orgs === 1 ? "organisation" : "organisations"}` : "",
  ].filter(Boolean)
  return `Join the ${parts.join(" and ")} who ${people + orgs === 1 ? "is" : "are"} already part of the community.`
}

/** A message written on /members/pending: at most this many characters. */
export const REMINDER_MESSAGE_MAX = 4000

/** The reminder to pay: the message (ours, or a steward's: each blank line starts a paragraph), then the button to pay. */
export function buildPaymentReminderEmail(a: Application, vouchers: Array<{ name: string }>, message?: string, members?: MemberOverview | null): { subject: string; html: string; text: string } {
  const body = (message?.trim() || paymentReminderMessage(a, vouchers, members)).slice(0, REMINDER_MESSAGE_MAX)
  return render("Your Commons Hub membership: one last step", [
    ...body.split(/\n\s*\n/).map((p) => ({ p: p.trim() })).filter((b) => b.p),
    { button: "Pay my membership", href: paymentUrlFor(a) },
  ])
}

/** Days after applying before the one invitation to come and meet members, if they're still short of vouches. */
export const VOUCH_REMINDER_DAYS = 14
/** How far ahead the events in that invitation go. */
export const VOUCH_REMINDER_EVENTS_DAYS = 14
export const EVENTS_URL = `${SITE}/events`

const TZ = "Europe/Brussels"
const NUMBERS = ["no", "one", "two", "three", "four", "five"]
const count = (n: number, one: string, many: string) => `${NUMBERS[n] ?? n} ${n === 1 ? one : many}`
const and = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : (list[0] ?? ""))

/** The next Friday at 12:30 in Brussels (today, if it's Friday before the potluck ends). */
export function nextPotluck(now = new Date()): Date {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getTime() + i * 86_400_000)
    const day = d.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long" })
    const hour = Number(d.toLocaleString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }))
    if (day === "Friday" && (i > 0 || hour < 14)) return d
  }
  return now
}

/** Who vouched, each "(cced)" when they're in cc, with the verb that agrees: "Alex (cced) and Inge have". */
export function vouchedLine(vouchers: Array<{ name: string; cc?: boolean }>): string {
  const allCc = vouchers.length > 1 && vouchers.every((v) => v.cc)
  const names = allCc ? `${and(vouchers.map((v) => v.name))} (both cced)` : and(vouchers.map((v) => (v.cc ? `${v.name} (cced)` : v.name)))
  return `${names} ${vouchers.length === 1 ? "has" : "have"} already vouched for you.`
}

/**
 * Two weeks after applying, still short of vouches: come and meet members. The Friday potluck, the
 * events of the next two weeks, or write to hello@ to arrange a meeting. Those who already vouched
 * are named (in cc when we can reach them): ask them to help get the last vouches.
 */
export function buildVouchReminderEmail(
  a: Application,
  vouchers: Array<{ name: string; cc?: boolean }>,
  events: Array<{ name: string; startAt: string; url: string }>,
  now = new Date(),
): { subject: string; html: string; text: string } {
  const missing = Math.max(1, VOUCHES_NEEDED - vouchers.length)
  const applied = new Date(a.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: TZ })
  const friday = nextPotluck(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TZ })
  const when = (iso: string) =>
    `${new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ })}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ })}`
  const href = (url: string) => (url.startsWith("/") ? `${SITE}${url}` : url)
  const asked = vouchers.length
    ? `Ask them to help you secure the ${missing === 1 ? "last vouch" : `last ${NUMBERS[missing]} vouches`} still needed.`
    : ""
  return render(`Come and meet us at the Commons Hub, ${firstName(a)}`, [
    { p: `Hi ${firstName(a)},` },
    {
      p: vouchers.length
        ? `Thank you for applying to become a member of the Commons Hub Brussels on ${applied}. To be accepted, ${count(VOUCHES_NEEDED, "member", "members")} need to vouch for you: you have ${count(vouchers.length, "vouch", "vouches")} so far, ${count(missing, "more is", "more are")} needed.`
        : `Thank you for applying to become a member of the Commons Hub Brussels on ${applied}. To be accepted, ${count(VOUCHES_NEEDED, "member", "members")} need to vouch for you, and nobody has yet. Members vouch for people they've met, so the best next step is to come and meet us.`,
    },
    ...(vouchers.length ? [{ p: `${vouchedLine(vouchers)} ${asked}` }] : []),
    { h: "Come and meet us" },
    { p: `Every Friday, join our community potluck: come at 12:30 and bring something to share. The next one is on ${friday}, at ${ADDRESS}.` },
    { link: "About the Friday potluck", href: POTLUCK_URL },
    ...(events.length
      ? [
          { p: events.length === 1 ? "Or come to our upcoming event in the next two weeks:" : "Or come to one of our upcoming events in the next two weeks:" },
          { events: events.map((e) => ({ when: when(e.startAt), name: e.name, href: href(e.url) })) },
          { link: "See all upcoming events", href: EVENTS_URL },
        ]
      : [{ link: "See all upcoming events", href: EVENTS_URL, before: "Or come to one of our events:" }]),
    { link: HELLO, href: `mailto:${HELLO}`, before: "Can't make it to any of those? Write to", after: "and we'll arrange a time to meet." },
    { p: "We look forward to having you as part of the community." },
    { p: "Warm regards,\nThe Commons Hub Brussels community" },
  ])
}

/** What they'll pay, in words. */
export function priceOf(a: Pick<Application, "type" | "monthly">): string {
  if (a.type === "organisation") return "€200 a year"
  if (a.type === "community") return "€100 a year"
  const monthly = a.monthly ?? 10
  return `€${monthly} a month (${MONTHLY_PRICES.find((p) => p.amount === monthly)?.label.toLowerCase()})`
}

/** The payment link for their membership: organisations and communities a year, individuals the monthly amount they chose. */
export function paymentLinkFor(a: Pick<Application, "type" | "monthly">): string {
  if (a.type === "organisation") return PAYMENT_LINKS.organisation.url
  if (a.type === "community") return PAYMENT_LINKS.community.url
  return PAYMENT_LINKS[`individual${a.monthly ?? 10}`].url
}

/** The payment link for an application: tied to it, with their email filled in. */
export const paymentUrlFor = (a: Pick<Application, "id" | "email" | "type" | "monthly">) =>
  `${paymentLinkFor(a)}?client_reference_id=${encodeURIComponent(`application_${a.id}`)}&prefilled_email=${encodeURIComponent(a.email)}`

/** The application a Stripe checkout pays for, from its client_reference_id. */
/** A checkout started from a member's dashboard: client_reference_id discord_<id> (components/dashboard/membership-plan.tsx). */
export const discordIdFromReference = (ref: string | null | undefined) => ref?.match(/^discord_(\d{5,25})$/)?.[1] ?? null
export const applicationIdFromReference = (ref: string | null | undefined) => ref?.match(/^application_([\w-]{6,40})$/)?.[1] ?? null
