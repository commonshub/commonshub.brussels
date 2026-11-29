import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { HubHome } from "@/components/hub/hub-home"
import { signedInMember } from "@/lib/hub-access"
import { loadHubToday } from "@/lib/hub-today"
import { todayPath } from "@/lib/today-path"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Today at the Commons Hub",
  robots: { index: false },
}

/**
 * /today: for a member signed in, "Today at the Commons Hub" as the tablet
 * shows it, where every action is theirs (nobody asks who they are). For
 * anyone else, today's page (/YYYY/MM/DD in Brussels). redirect() sends a
 * relative Location: behind the proxy the request URL is the container's.
 */
export default async function TodayPage() {
  const me = await signedInMember()
  if (!me) redirect(todayPath())
  return <HubHome initial={await loadHubToday({ trusted: true, me })} mode="me" />
}
