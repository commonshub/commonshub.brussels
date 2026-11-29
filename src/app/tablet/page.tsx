import type { Metadata, Viewport } from "next"
import { cookies } from "next/headers"

import { HubHome } from "@/components/hub/hub-home"
import { loadHubToday } from "@/lib/hub-today"
import { isTrusted, TRUST_COOKIE } from "@/lib/tablet-trust"

// Reads the door, the relays and the dataset at request time.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Today at the Commons Hub",
  description: "The community tablet at the Commons Hub: who is in the space, what is on today, who is on shift and what needs doing.",
  robots: { index: false },
  // Installable on the hub's tablet: from the home screen it opens full screen, without the browser around it.
  manifest: "/tablet-app/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Hub tablet", statusBarStyle: "black-translucent" },
  icons: { icon: "/tablet-app/icon-192.png", apple: "/tablet-app/icon-192.png" },
}

export const viewport: Viewport = { themeColor: "#FF4C02" }

/**
 * The community tablet's home (portrait): "Today at the Commons Hub" (components/hub/hub-home.tsx).
 * Signing up for a shift opens /tablet/shifts, the calendar it used to show.
 */
export default async function TabletPage() {
  // The hub's own tablet (paired by a steward, see lib/tablet-trust) sees names and can act for whoever stands at it.
  const trusted = isTrusted((await cookies()).get(TRUST_COOKIE)?.value)
  return <HubHome initial={await loadHubToday({ trusted })} mode="tablet" />
}
