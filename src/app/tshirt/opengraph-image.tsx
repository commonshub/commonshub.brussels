import { readFile } from "fs/promises"
import { join } from "path"
import { ImageResponse } from "next/og"

import { batchClosed, TSHIRT } from "@/lib/tshirt"

export const runtime = "nodejs"
// The line about the batch changes when it closes.
export const revalidate = 3600
export const alt = "The Commons Hub T-shirt: black or cream, €35, pre-order with pickup at the Hub"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

const ORANGE = "#FF4C02"
const INK = "#001309"
const PAGE = "#FAF4EF"
const STONE = "#60514F"
const CLAY = "#EFE2D8"
const ASTERISK =
  "M213.528 91L126.722 141.505L201.691 225.154L92 201.48V302.49L201.691 280.394L126.722 359.308L213.528 409.813L250.223 303.632L286.918 409.813L373.723 359.308L298.755 280.394L408.446 302.49V201.48L298.755 225.154L373.723 141.505L286.918 91L250.223 190.155L213.528 91Z"

// From public/ (the Docker image ships it; src/ is not there at runtime).
const asset = (...p: string[]) => readFile(join(process.cwd(), "public", ...p))
const photo = async (name: string) => `data:image/jpeg;base64,${(await asset("images", "tshirt", name)).toString("base64")}`
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })

const CARD = 300
/**
 * A shirt on a white card. The photos are 323×462 with room above the shirt
 * and thumbnails below it: show the square the page shows (20% down).
 */
function Card({ src, label, rotate, top, left }: { src: string; label: string; rotate: number; top: number; left: number }) {
  const h = Math.round((CARD * 462) / 323)
  return (
    <div
      style={{
        position: "absolute",
        top,
        left,
        width: CARD + 24,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "12px 12px 18px",
        background: "white",
        borderRadius: 28,
        border: `2px solid ${CLAY}`,
        boxShadow: "0 18px 40px rgba(43, 30, 28, 0.16)",
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <div style={{ width: CARD, height: CARD, display: "flex", overflow: "hidden", borderRadius: 18 }}>
        <img src={src} alt="" width={CARD} height={h} style={{ marginTop: -Math.round((h - CARD) * 0.2) }} />
      </div>
      <div style={{ alignSelf: "flex-start", marginTop: 10, marginLeft: 6, fontSize: 18, fontWeight: 500, letterSpacing: 2, textTransform: "uppercase", color: STONE }}>{label}</div>
    </div>
  )
}

/** The preview when /tshirt is shared: the two shirts, the price, and the batch. */
export default async function Image() {
  const [blackFront, creamBack, medium, extraBold] = await Promise.all([
    photo("black-front.jpg"),
    photo("cream-back.jpg"),
    asset("fonts", "DMSans-Medium.ttf"),
    asset("fonts", "DMSans-ExtraBold.ttf"),
  ])
  const closed = batchClosed()
  const pills = [
    { text: `${TSHIRT.colours.join(" or ")}`, strong: false },
    { text: TSHIRT.sizes.join(" · "), strong: false },
    { text: closed ? "Next batch open" : `Order by ${day(TSHIRT.batchCloses)}`, strong: true },
  ]

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: PAGE, position: "relative", fontFamily: "DM Sans", fontWeight: 500 }}>

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 0 56px 64px", width: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="52" height="52" viewBox="0 0 500 500">
              <rect width="500" height="500" rx="250" fill={ORANGE} />
              <path d={ASTERISK} fill="#FBF4F2" />
            </svg>
            <div style={{ fontSize: 26, fontWeight: 800, color: INK }}>Commons Hub Brussels</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", whiteSpace: "nowrap", fontSize: 62, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: INK }}>The Commons Hub</div>
            <div style={{ display: "flex", whiteSpace: "nowrap", fontSize: 62, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: INK }}>
              <span>T-shirt</span>
              <span style={{ color: ORANGE, marginLeft: 16 }}>pre-order</span>
            </div>
            <div style={{ marginTop: 18, fontSize: 25, lineHeight: 1.35, color: STONE }}>Recycled cotton, printed for the community.</div>
            <div style={{ fontSize: 25, lineHeight: 1.35, color: STONE }}>Community is immunity across the back.</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
              <div style={{ fontSize: 60, fontWeight: 800, color: INK, letterSpacing: -2, lineHeight: 1 }}>{`€${TSHIRT.unitPrice}`}</div>
              <div style={{ fontSize: 22, color: STONE }}>VAT included · pickup at the Hub</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {pills.map((p) => (
                <div
                  key={p.text}
                  style={{
                    display: "flex",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    fontSize: 20,
                    fontWeight: p.strong ? 800 : 500,
                    padding: "8px 18px",
                    borderRadius: 999,
                    background: p.strong ? ORANGE : CLAY,
                    color: p.strong ? "white" : INK,
                  }}
                >
                  {p.text}
                </div>
              ))}
            </div>
          </div>
        </div>

        <Card src={blackFront} label="Black" rotate={-5} top={95} left={640} />
        <Card src={creamBack} label="Cream" rotate={5} top={140} left={850} />
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "DM Sans", data: medium, weight: 500, style: "normal" },
        { name: "DM Sans", data: extraBold, weight: 800, style: "normal" },
      ],
    },
  )
}
