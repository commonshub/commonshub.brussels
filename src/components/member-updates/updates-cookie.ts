"use client"

import { UPDATES_COOKIE, parseUpdatesCookie, type UpdateState } from "@/lib/member-updates-cookie"

/** Records on this device that an update was read or dismissed (dismissed stays dismissed). */
export function setUpdateState(slug: string, state: UpdateState) {
  const current = parseUpdatesCookie(document.cookie.split("; ").find((c) => c.startsWith(`${UPDATES_COOKIE}=`))?.slice(UPDATES_COOKIE.length + 1))
  if (current[slug] === "dismissed" || current[slug] === state) return
  current[slug] = state
  document.cookie = `${UPDATES_COOKIE}=${encodeURIComponent(JSON.stringify(current))}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`
}
