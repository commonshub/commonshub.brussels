import { NextResponse } from "next/server"

import { KIND_COMMENT } from "@/lib/nostr-conventions"
import { publishAsSite } from "@/lib/nostr-server"
import { isOperator } from "@/lib/operator"

export const dynamic = "force-dynamic"

/** chb's annotation URIs this route signs for: on-chain transactions (Gnosis 100, Celo 42220). */
const TX_URI = /^ethereum:(100|42220):tx:0x[0-9a-f]{64}$/

/**
 * An operator annotates on-chain transactions with the site's key (trusted by
 * chb): one annotation snapshot per URI (kind 1111, `i` + `k`, chb's
 * docs/annotations.md), e.g. ["t", "ignore"] to leave them out of the
 * dataset. A snapshot replaces the URI's previous one, so use it on
 * transactions without other annotations, or repeat their fields.
 * POST { uris: string[], tags: [string, string][], content?, dryRun? }.
 * Only from the server itself (AUTH_SECRET header).
 */
export async function POST(request: Request) {
  if (!isOperator(request)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = ((await request.json().catch(() => ({}))) ?? {}) as { uris?: unknown; tags?: unknown; content?: unknown; dryRun?: unknown }
  const uris = Array.isArray(body.uris) ? body.uris.filter((u): u is string => typeof u === "string").map((u) => u.toLowerCase()) : []
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is [string, string] => Array.isArray(t) && t.length === 2 && t.every((v) => typeof v === "string") && !["i", "k", "I", "K"].includes(t[0])) : []
  if (!uris.length || uris.length > 200 || uris.some((u) => !TX_URI.test(u)) || !tags.length) {
    return NextResponse.json({ error: "uris (on-chain tx URIs, 200 at most) and tags are required" }, { status: 400 })
  }
  const content = typeof body.content === "string" ? body.content.slice(0, 500) : ""
  const template = (uri: string) => ({ kind: KIND_COMMENT, created_at: Math.floor(Date.now() / 1000), tags: [["i", uri], ["k", "ethereum:tx"], ...tags], content })
  if (body.dryRun) return NextResponse.json({ count: uris.length, example: template(uris[0]) })
  const results: Array<{ uri: string; accepted: number }> = []
  for (const uri of uris) {
    const r = await publishAsSite(template(uri)).catch(() => ({ accepted: [] as string[] }))
    results.push({ uri, accepted: r.accepted.length })
  }
  return NextResponse.json({ published: results.filter((r) => r.accepted > 0).length, failed: results.filter((r) => !r.accepted).map((r) => r.uri) })
}
