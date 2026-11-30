import { ROLLUP, ellipseRing, rollupCloud } from "@/lib/rollup-cloud"

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

describe("rollup cloud", () => {
  it("spaces a ring's points evenly, the first at the top", () => {
    const ring = ellipseRing(12, 300, 400)
    expect(ring[0].x).toBeCloseTo(0, 0)
    expect(ring[0].y).toBeCloseTo(-400, 0)
    const steps = ring.map((p, i) => dist(p, ring[(i + 1) % ring.length]))
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(12)
  })

  it.each([
    [24, 90],
    [23, 60],
    [30, 200],
    [3, 5],
  ])("places %i partners and %i members without overlap, inside the banner", (partners, members) => {
    const cloud = rollupCloud(partners, members)
    expect(cloud.partners.length).toBeLessThanOrEqual(partners)
    expect(cloud.members.length).toBeLessThanOrEqual(members)
    if (partners <= 24) expect(cloud.partners).toHaveLength(partners)
    if (members <= 90) expect(cloud.members).toHaveLength(members)
    const all = [
      ...cloud.partners.map((p) => ({ ...p, r: ROLLUP.partnerSize / 2 })),
      ...cloud.members.map((p) => ({ ...p, r: ROLLUP.memberSize / 2 })),
      { x: 0, y: 0, r: ROLLUP.logo / 2 },
    ]
    for (let i = 0; i < all.length; i++) {
      // 850mm wide: at least 15mm from each edge.
      expect(Math.abs(all[i].x) + all[i].r).toBeLessThanOrEqual(425 - 15)
      for (let j = i + 1; j < all.length; j++) expect(dist(all[i], all[j])).toBeGreaterThanOrEqual(all[i].r + all[j].r)
    }
  })
})
