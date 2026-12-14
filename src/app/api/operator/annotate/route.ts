import { NextResponse } from "next/server"

import { KIND_COMMENT } from "@/lib/nostr-conventions"
import { publishAsSite } from "@/lib/nostr-server"
import { isOperator } from "@/lib/operator"

export const dynamic = "force-dynamic"

/** chb's annotation URIs this route signs for: on-chain transactions and addresses (Gnosis 100, Celo 42220). */
const TX_URI = /^ethereum:(100|42220):tx:0x[0-9a-f]{64}$/
const ADDRESS_URI = /^ethereum:(100|42220):address:0x[0-9a-f]{40}$/

/** The `k` tag chb gives a URI (its uriKind): ethereum:tx or ethereum:address. */
const kindOf = (uri: string) => (ADDRESS_URI.test(uri) ? "ethereum:address" : "ethereum:tx")

/**
 * An operator annotates on-chain transactions with the site's key (trusted by
 * chb): one annotation snapshot per URI (kind 1111, `i` + `k`, chb's
 * docs/annotations.md), e.g. ["t", "ignore"] to leave them out of the
 * dataset. Or names an address: ["name", …], ["about", …], ["picture", …]
 * with a kind-0 style JSON profile as content (chb's parseAddressMetadata).
 * A snapshot replaces the URI's previous one, so use it on transactions
 * without other annotations, or repeat their fields.
 * POST { uris: string[], tags: [string, string][], content?, dryRun? }.
 * Only from the server itself (AUTH_SECRET header).
 */
export async function POST(request: Request) {
  if (!isOperator(request)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = ((await request.json().catch(() => ({}))) ?? {}) as { uris?: unknown; tags?: unknown; content?: unknown; dryRun?: unknown }
  const uris = Array.isArray(body.uris) ? body.uris.filter((u): u is string => typeof u === "string").map((u) => u.toLowerCase()) : []
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is [string, string] => Array.isArray(t) && t.length === 2 && t.every((v) => typeof v === "string") && !["i", "k", "I", "K"].includes(t[0])) : []
  if (!uris.length || uris.length > 200 || uris.some((u) => !TX_URI.test(u) && !ADDRESS_URI.test(u)) || !tags.length) {
    return NextResponse.json({ error: "uris (on-chain tx or address URIs, 200 at most) and tags are required" }, { status: 400 })
  }
  const content = typeof body.content === "string" ? body.content.slice(0, 1000) : ""
  const template = (uri: string) => ({ kind: KIND_COMMENT, created_at: Math.floor(Date.now() / 1000), tags: [["i", uri], ["k", kindOf(uri)], ...tags], content })
  if (body.dryRun) return NextResponse.json({ count: uris.length, example: template(uris[0]) })
  const results: Array<{ uri: string; accepted: number }> = []
  for (const uri of uris) {
    const r = await publishAsSite(template(uri)).catch(() => ({ accepted: [] as string[] }))
    results.push({ uri, accepted: r.accepted.length })
  }
  return NextResponse.json({ published: results.filter((r) => r.accepted > 0).length, failed: results.filter((r) => !r.accepted).map((r) => r.uri) })
}
