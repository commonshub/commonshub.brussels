import type { PassSummary } from "@/lib/guest-pass"

export const SHORT_CODE_RE = /^[A-Za-z0-9]{6,8}$/

export const botBase = () => process.env.TOKEN_BOT_URL?.replace(/\/$/, "") || null

/** What a short pass link is and when (never who), from the bot; null for anything else or when it can't say. */
export async function passSummary(code: string): Promise<PassSummary | null> {
  const base = botBase()
  if (!base || !SHORT_CODE_RE.test(code)) return null
  try {
    const res = await fetch(`${base}/p/${code}/summary`, { signal: AbortSignal.timeout(3000), cache: "no-store" })
    if (!res.ok) return null
    const s = (await res.json()) as PassSummary
    return Number.isFinite(s.startTime) && s.duration > 0 && (s.kind === "coworking" || s.kind === "room") ? s : null
  } catch {
    return null
  }
}
