import { NextResponse } from "next/server"

import { attestDevice } from "@/lib/nostr-trust"
import { isTrusted, trustCookieOf } from "@/lib/tablet-trust"

export const dynamic = "force-dynamic"

/**
 * The paired tablet's own nostr key (made on the tablet, kept there: only the public key comes
 * here): the site vouches for it, so its check-ins and todos count and the community relay takes
 * them. Only from the paired tablet (its trust cookie, left by a steward's pairing).
 */
export async function POST(request: Request) {
  if (!isTrusted(trustCookieOf(request))) return NextResponse.json({ error: "Pair the tablet first (a steward scans its code)" }, { status: 403 })
  let pubkey: unknown
  try {
    pubkey = ((await request.json()) as { pubkey?: unknown }).pubkey
  } catch {}
  if (typeof pubkey !== "string" || !/^[0-9a-f]{64}$/.test(pubkey)) return NextResponse.json({ error: "A hex pubkey is required" }, { status: 400 })
  try {
    const r = await attestDevice(pubkey, "Hub tablet")
    if (r === "published") console.log(`[tablet] vouched for the tablet's key ${pubkey.slice(0, 12)}…`)
    return NextResponse.json({ ok: true, attested: r }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[tablet] could not vouch for the key:", error)
    return NextResponse.json({ error: "The relays did not take it, try again" }, { status: 502 })
  }
}
