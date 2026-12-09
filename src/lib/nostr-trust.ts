/**
 * The keys the site vouches for: every key in its kind 31926 attestations. That is each member's
 * devices (d = discord:<id>, /api/nostr/link) and the hub's tablet once a steward paired it
 * (d = hub-device:<key>). relay.commonshub.brussels lets those keys write; the hub trusts their
 * check-ins, and their deletes on the todo list.
 */

import { KIND_ATTESTATION, latestAddressable } from "./nostr-conventions"
import { COMMUNITY, publishAsSite, queryRelays, siteIdentity } from "./nostr-server"

export const DEVICE_D_PREFIX = "hub-device:"

let cache: { at: number; keys: Set<string> } | null = null
const FRESH_MS = 60_000

/** Every key the site vouches for (attested and not since dropped), fresh within a minute. */
export async function trustedKeys(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.keys
  const site = siteIdentity()
  if (!site) return new Set()
  const events = await queryRelays({ kinds: [KIND_ATTESTATION], authors: [site.pubkey], limit: 2000 })
  const keys = new Set<string>()
  for (const e of latestAddressable(events.filter((x) => x.pubkey === site.pubkey))) for (const t of e.tags) if (t[0] === "p" && /^[0-9a-f]{64}$/.test(t[1] ?? "")) keys.add(t[1])
  cache = { at: Date.now(), keys }
  return keys
}

/** Count a key as vouched for right away (the relays take a moment to show the new attestation). */
export function trustNow(pubkey: string) {
  if (cache) cache.keys.add(pubkey)
}

/**
 * Vouch for the hub's tablet: its own key, made on the tablet, which never leaves it. Once,
 * at pairing (and again if the relays lost it). `revoke` drops it: an attestation without keys.
 */
export async function attestDevice(pubkey: string, label: string, opts: { revoke?: boolean; now?: Date } = {}): Promise<"published" | "unchanged"> {
  const site = siteIdentity()
  if (!site) throw new Error("No Nostr identity")
  const d = `${DEVICE_D_PREFIX}${pubkey}`
  const previous = latestAddressable(await queryRelays({ kinds: [KIND_ATTESTATION], authors: [site.pubkey], "#d": [d] }))[0]
  const has = !!previous?.tags.some((t) => t[0] === "p" && t[1] === pubkey)
  if (has === !opts.revoke) return "unchanged"
  await publishAsSite({
    kind: KIND_ATTESTATION,
    created_at: Math.floor((opts.now ?? new Date()).getTime() / 1000),
    tags: [["d", d], ...(opts.revoke ? [] : [["p", pubkey]]), ["role", "hub-device"], ["i", `discord:${COMMUNITY.guildId}`]],
    content: JSON.stringify({ name: label.slice(0, 60), device: true }),
  })
  if (opts.revoke) cache?.keys.delete(pubkey)
  else trustNow(pubkey)
  return "published"
}
