/**
 * Where the partners' logos and the members' avatars sit on the rollup
 * (/posters/rollup): rings around the hub's logo, taller than wide like the
 * banner, in millimetres from the logo's centre. Pure, so it is tested.
 */

export interface Spot {
  x: number
  y: number
}

/** `count` points at equal distances along an ellipse (half-axes ax, ay), the first at the top plus `phase` (a share of one step). */
export function ellipseRing(count: number, ax: number, ay: number, phase = 0): Spot[] {
  if (count <= 0) return []
  const N = 2880
  const pts = Array.from({ length: N + 1 }, (_, k) => {
    const t = -Math.PI / 2 + (k / N) * 2 * Math.PI
    return { x: Math.cos(t) * ax, y: Math.sin(t) * ay }
  })
  const cum = [0]
  for (let k = 1; k <= N; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y))
  const total = cum[N]
  const out: Spot[] = []
  let k = 0
  for (let i = 0; i < count; i++) {
    const target = (((i + phase) % count) / count) * total
    if (target < cum[k]) k = 0
    while (k < N && cum[k + 1] < target) k++
    out.push({ x: pts[k].x, y: pts[k].y })
  }
  return out
}

/** The length of an ellipse, near enough (Ramanujan). */
export const ellipseLength = (ax: number, ay: number) => Math.PI * (3 * (ax + ay) - Math.sqrt((3 * ax + ay) * (ax + 3 * ay)))

export const ROLLUP = {
  logo: 230,
  partnerSize: 62,
  memberSize: 40,
  /** Half-axes of the partners' ring and of the members' rings, inside out. */
  partnerRing: [255, 330] as [number, number],
  memberRings: [
    [330, 415],
    [385, 475],
  ] as Array<[number, number]>,
  /** The least room between two neighbours on a ring. */
  gap: 6,
}

/**
 * Partners on the inner ring, members shared over the outer rings by each
 * ring's length (so neighbours keep the same distance), the most active
 * closest to the logo. More than fits is left out: `members` says how many
 * were placed.
 */
export function rollupCloud(partners: number, members: number, o = ROLLUP): { partners: Spot[]; members: Spot[] } {
  const room = (ring: [number, number], size: number) => Math.floor(ellipseLength(ring[0], ring[1]) / (size + o.gap))
  const partnerSpots = ellipseRing(Math.min(partners, room(o.partnerRing, o.partnerSize)), o.partnerRing[0], o.partnerRing[1])
  const rooms = o.memberRings.map((r) => room(r, o.memberSize))
  const placed = Math.min(members, rooms.reduce((a, b) => a + b, 0))
  const lengths = o.memberRings.map((r) => ellipseLength(r[0], r[1]))
  const sum = lengths.reduce((a, b) => a + b, 0)
  const counts = lengths.map((l, i) => Math.min(rooms[i], Math.floor((placed * l) / sum)))
  for (let i = counts.length - 1; counts.reduce((a, b) => a + b, 0) < placed; i = (i - 1 + counts.length) % counts.length) if (counts[i] < rooms[i]) counts[i]++
  const memberSpots = o.memberRings.flatMap((r, i) => ellipseRing(counts[i], r[0], r[1], i % 2 === 0 ? 0.5 : 0))
  return { partners: partnerSpots, members: memberSpots }
}
