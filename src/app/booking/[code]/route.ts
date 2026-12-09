import { NextResponse } from "next/server"

/**
 * A short link to a pass (commonshub.brussels/booking/<code>), made by the bot when a member books
 * for someone. The bot keeps where it leads: we only forward the code, and its redirect lands on
 * /pass with the signed door link in the fragment, so this server never sees it.
 */
export function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return params.then(({ code }) => {
    const base = process.env.TOKEN_BOT_URL
    if (!/^[A-Za-z0-9]{6,8}$/.test(code) || !base) return new NextResponse("This link doesn't exist.", { status: 404 })
    return NextResponse.redirect(`${base.replace(/\/$/, "")}/p/${code}`, { status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } })
  })
}
