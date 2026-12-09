import { ImageResponse } from "next/og"

import { passDay, passTime, passWindow } from "@/lib/guest-pass"
import { passSummary } from "@/lib/pass-summary"

export const runtime = "nodejs"

function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 500 500">
      <rect width="500" height="500" rx="250" fill="#FF4C02" />
      <path
        d="M213.528 91L126.722 141.505L201.691 225.154L92 201.48V302.49L201.691 280.394L126.722 359.308L213.528 409.813L250.223 303.632L286.918 409.813L373.723 359.308L298.755 280.394L408.446 302.49V201.48L298.755 225.154L373.723 141.505L286.918 91L250.223 190.155L213.528 91Z"
        fill="#FBF4F2"
      />
    </svg>
  )
}

/** The link preview of a short pass link: a ticket saying what it is and when. Never who. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const s = await passSummary(code)
  const w = s && passWindow(s.startTime, s.duration)
  const kind = !s ? "Guest pass" : s.kind === "room" ? "Room booking" : "Coworking pass"
  const detail = !s ? "" : s.kind === "room" ? s.room ?? "" : s.length === "day" ? "Full day" : "Half day"
  const sameDay = w && passDay(w.from) === passDay(w.until)

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#FBF4F2", padding: 48 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", borderRadius: 32, overflow: "hidden", background: "#fff", boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }}>
          <div style={{ display: "flex", flexDirection: "column", background: "#D9412E", color: "#fff", padding: "36px 56px" }}>
            <div style={{ fontSize: 30, letterSpacing: 3, textTransform: "uppercase", opacity: 0.9 }}>{detail ? `${kind} · ${detail}` : kind}</div>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 56px", color: "#1a1a1a" }}>
            {w ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>{passDay(w.from)}</div>
                <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.1, color: "#D9412E" }}>
                  {`${passTime(w.from)}–${passTime(w.until)}${sameDay ? "" : ` (${passDay(w.until)})`}`}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 64, fontWeight: 800 }}>Commons Hub Brussels</div>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 20, borderTop: "3px dashed #e5ddd9", padding: "24px 56px", fontSize: 28, color: "#555" }}>
            <Logo size={56} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ color: "#1a1a1a", fontWeight: 700 }}>Commons Hub Brussels</div>
              <div>Rue de la Madeleine 51 · in front of Brussels Central</div>
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=300" } },
  )
}
