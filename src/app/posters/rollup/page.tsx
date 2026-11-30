import type { Metadata } from "next"
import QRCode from "qrcode"

import { u } from "@/components/poster/poster"
import { PrintButton } from "@/components/poster/print-button"
import { CloudImage } from "@/components/screen/cloud-image"
import { loadMembersScreen } from "@/lib/members-screen"
import { ROLLUP, rollupCloud } from "@/lib/rollup-cloud"

// The members come from the dataset volume, read at request time.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Rollup | Commons Hub Brussels",
  description: "The Commons Hub Brussels rollup banner, 85 × 200 cm: the hub's logo surrounded by its partner organisations and members.",
  robots: { index: false },
}

/** Always the public address, whichever copy of the site prints the rollup. */
const SITE_URL = "https://commonshub.brussels"

const ORANGE = "#FF4C02"
const CREAM = "#FAF4EF"
const INK = "#2B1E1C"

/** The banner, in millimetres. The bottom stays empty: it sits in the rollup's base. */
const W = 850
const H = 2000
const CLOUD_Y = 960

/**
 * Sized in `--u`: 1mm in print (one 850 × 2000 mm page), smaller on screen so
 * the preview fits a phone. Backgrounds are printed (the orange is the point).
 */
const css = `
  .rollup { --u: calc((min(100vw, 720px) - 32px) / ${W}); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: ${W}mm ${H}mm; margin: 0; }
  @media print {
    .rollup { --u: 1mm; }
    html, body { background: ${ORANGE} !important; height: auto !important; min-height: 0 !important; }
    header, footer, .print\\:hidden { display: none !important; }
    main { min-height: 0 !important; padding: 0 !important; }
    body * { visibility: hidden !important; }
    .rollup, .rollup * { visibility: visible !important; }
    .rollup-sheet { display: block !important; padding: 0 !important; margin: 0 !important; max-width: none !important; }
    .rollup { box-shadow: none !important; border-radius: 0 !important; height: calc(var(--u) * ${H - 1}) !important; break-after: avoid; page-break-after: avoid; }
  }
`

/** The logo for an orange background: the orange asterisk on a cream disc. */
function RollupLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 500 500" className={className} aria-hidden="true">
      <circle cx="250" cy="250" r="250" fill={CREAM} />
      <path
        d="M213.528 91L126.722 141.505L201.691 225.154L92 201.48V302.49L201.691 280.394L126.722 359.308L213.528 409.813L250.223 303.632L286.918 409.813L373.723 359.308L298.755 280.394L408.446 302.49V201.48L298.755 225.154L373.723 141.505L286.918 91L250.223 190.155L213.528 91Z"
        fill={ORANGE}
      />
    </svg>
  )
}

/**
 * A rollup banner for the hub, 85 × 200 cm, orange all over: the name at eye
 * level, the logo surrounded by the partners' logos and the members' avatars
 * (the same people and organisations as /members/screen, public data only),
 * and a QR code to the site at hand height.
 */
export default async function RollupPage() {
  const qr = await QRCode.toString(SITE_URL, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: INK, light: "#0000" } })
  const { items } = loadMembersScreen()
  const partners = items.filter((i) => i.kind === "partner")
  const members = items.filter((i) => i.kind === "member")
  const cloud = rollupCloud(partners.length, members.length)
  const at = (p: { x: number; y: number }, size: number) => ({ left: u(W / 2 + p.x), top: u(CLOUD_Y + p.y), width: u(size), height: u(size) })

  return (
    <div className="rollup-sheet mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-8">
      <style>{css}</style>

      <div className="print:hidden flex w-full flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">Rollup</h1>
          <p className="text-sm text-muted-foreground">
            85 × 200 cm. Press Print and save it as a PDF: the page is already the right size (no margins, with background graphics). The bottom 20 cm stays empty for the base.
          </p>
        </div>
        <PrintButton />
      </div>

      <div className="rollup relative overflow-hidden shadow-sm" style={{ width: u(W), height: u(H), background: ORANGE, color: CREAM }}>
        <div className="absolute inset-x-0 text-center" style={{ top: u(105) }}>
          <div style={{ fontSize: u(118), lineHeight: 0.98, fontWeight: 800, letterSpacing: "-0.04em" }}>
            Commons Hub
            <br />
            Brussels
          </div>
          <div style={{ marginTop: u(26), fontSize: u(37), lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.01em" }}>A space for rebuilding the commons</div>
        </div>

        {cloud.partners.map((p, i) => (
          <div key={partners[i].id} className="absolute -translate-x-1/2 -translate-y-1/2" style={at(p, ROLLUP.partnerSize)}>
            <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white" style={{ padding: u(8) }}>
              <CloudImage src={partners[i].image} className="max-h-full max-w-full object-contain" />
            </div>
          </div>
        ))}
        {cloud.members.map((p, i) => (
          <div key={members[i].id} className="absolute -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full" style={{ ...at(p, ROLLUP.memberSize), background: "rgba(255,255,255,0.25)", boxShadow: `0 0 0 ${u(1.6)} ${CREAM}` }}>
            <CloudImage src={`${members[i].image}${members[i].image.includes("?") ? "&" : "?"}size=512`} className="h-full w-full object-cover" />
          </div>
        ))}
        <div className="absolute -translate-x-1/2 -translate-y-1/2" style={at({ x: 0, y: 0 }, ROLLUP.logo)}>
          <RollupLogo className="block h-full w-full" />
        </div>

        <div className="absolute inset-x-0 flex items-center justify-center" style={{ top: u(1520), gap: u(44) }}>
          <div className="shrink-0" style={{ width: u(230), height: u(230), padding: u(20), borderRadius: u(18), background: CREAM }}>
            <div className="h-full w-full [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>
          <div>
            <div style={{ fontSize: u(58), lineHeight: 1.02, fontWeight: 800, letterSpacing: "-0.03em" }}>
              Join our
              <br />
              community
            </div>
            <div style={{ marginTop: u(18), fontSize: u(34), fontWeight: 700 }}>commonshub.brussels</div>
            <div style={{ marginTop: u(8), fontSize: u(24), lineHeight: 1.25, fontWeight: 500, opacity: 0.92 }}>
              Rue de la Madeleine 51
              <br />
              1000 Brussels
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
