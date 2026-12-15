import { cookies } from "next/headers"

import { MemberUpdateCard } from "./update-card"
import { UPDATES_COOKIE, dashboardUpdate, mayReadMemberUpdates, parseUpdatesCookie } from "@/lib/member-updates"

/**
 * The latest update to members on the dashboard, for members and contacts of
 * member organisations, until they dismiss it. Not when an admin looks at
 * someone else's dashboard (`readOnly`): the cookie is the viewer's.
 */
export async function DashboardMemberUpdate({ user, readOnly }: { user: { email?: string | null; discordId?: string | null }; readOnly?: boolean }) {
  if (readOnly) return null
  const shown = dashboardUpdate(parseUpdatesCookie((await cookies()).get(UPDATES_COOKIE)?.value))
  if (!shown || !(await mayReadMemberUpdates(user))) return null
  return <MemberUpdateCard slug={shown.update.slug} title={shown.update.title} summary={shown.update.summary} unread={shown.unread} />
}
