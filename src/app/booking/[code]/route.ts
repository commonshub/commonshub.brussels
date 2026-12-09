import { NextResponse } from "next/server"

import { passLabel, passWhen, passWindow } from "@/lib/guest-pass"
import { botBase, passSummary, SHORT_CODE_RE } from "@/lib/pass-summary"

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * A short link to a pass (commonshub.brussels/booking/<code>), made by the bot when a member books
 * for someone. The bot keeps where it leads: we only forward the code, and its redirect lands on
 * /pass with the signed door link in the fragment, so this server never sees it.
 *
 * For a pass, a small page first: a link preview (what and when, from the bot's summary, never who)
 * that sends the browser on at once. Anything else (a door link) is a plain redirect.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const base = botBase()
  if (!SHORT_CODE_RE.test(code) || !base) return new NextResponse("This link doesn't exist.", { status: 404 })
  const target = `${base}/p/${code}`
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
  const summary = await passSummary(code)
  if (!summary) return NextResponse.redirect(target, { status: 302, headers })

  const { from, until } = passWindow(summary.startTime, summary.duration)
  const title = `${passLabel(summary)}: ${passWhen(from, until)}`
  const description = "Commons Hub Brussels, Rue de la Madeleine 51, right in front of Brussels Central Station. Open this link to open the door."
  // Behind the proxy req.url is the container's own address: the public one, like metadataBase.
  const self = `https://commonshub.brussels/booking/${code}`
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Commons Hub Brussels">
<meta property="og:url" content="${esc(self)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(`${self}/og`)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script>location.replace(${JSON.stringify(target)})</script>
</head><body style="font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem">
<p><a href="${esc(target)}">Open your pass</a></p>
</body></html>`
  return new NextResponse(html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } })
}
