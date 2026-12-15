/** Which updates to members were read or dismissed on this device (a cookie: pure, also used in the browser). */

/** The cookie that remembers, on this device, which updates were read or dismissed. */
export const UPDATES_COOKIE = "member_updates"

export type UpdateState = "read" | "dismissed"

export function parseUpdatesCookie(value: string | undefined | null): Record<string, UpdateState> {
  if (!value) return {}
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: Record<string, UpdateState> = {}
    for (const [slug, state] of Object.entries(parsed)) {
      if (/^\d{6}$/.test(slug) && (state === "read" || state === "dismissed")) out[slug] = state
    }
    return out
  } catch {
    return {}
  }
}
