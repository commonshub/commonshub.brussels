/** A Discord member as the tablet autocomplete sees them. */
export interface NamedMember {
  id: string
  username: string
  displayName: string
  avatar: string | null
  /** Every name they go by: username, global name, server nickname. */
  names: string[]
}

/** Lowercase, no accents: "Benoît" matches "benoit". */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

/**
 * Members whose username or any name contains what was typed ("leen" finds
 * sunnyleen). Names starting with it come first, then a word starting with it,
 * then anywhere; alphabetical within each.
 */
export function matchMembers<T extends NamedMember>(members: T[], query: string, limit = 12): T[] {
  const q = fold(query.trim())
  if (!q) return []
  const rank = (m: T) => {
    let best = Infinity
    for (const name of m.names.map(fold)) {
      if (name.startsWith(q)) best = Math.min(best, 0)
      else if (name.split(/[\s._\-]+/).some((w) => w.startsWith(q))) best = Math.min(best, 1)
      else if (name.includes(q)) best = Math.min(best, 2)
    }
    return best
  }
  return members
    .map((m) => ({ m, r: rank(m) }))
    .filter((x) => x.r < Infinity)
    .sort((a, b) => a.r - b.r || a.m.displayName.localeCompare(b.m.displayName))
    .slice(0, limit)
    .map((x) => x.m)
}
