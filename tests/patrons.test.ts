import * as fs from "fs";
import * as path from "path";
import { parseLedger } from "@/lib/debt";
import { PATRON_PROFILES, patronsFromLedger, tierOf } from "@/lib/patrons";

const csv = fs.readFileSync(path.join(__dirname, "fixtures", "debt-tokens.csv"), "utf8");
const ledger = parseLedger(csv, "2026-08-20T00:00:00.000Z");
const { patrons, tiers, total } = patronsFromLedger(ledger);

describe("the founding patrons", () => {
  it("add up to what opened the hub", () => {
    expect(total).toBe(66_000);
    expect(patrons).toHaveLength(17);
    expect(tiers.flatMap((t) => t.patrons)).toHaveLength(17);
    expect(tiers.reduce((s, t) => s + t.patrons.reduce((x, p) => x + p.amount, 0), 0)).toBe(66_000);
  });

  it("sit in the highest tier their contribution reaches", () => {
    expect(tierOf(10_000)).toBe(10_000);
    expect(tierOf(5_000)).toBe(5_000);
    expect(tierOf(2_500)).toBe(2_000);
    expect(tierOf(1_999)).toBeNull();
    expect(tiers.map((t) => [t.tier, t.patrons.length])).toEqual([[10_000, 2], [5_000, 5], [2_000, 10]]);
  });

  it("count only the initial funding, not later debt tokens", () => {
    // Leen holds far more today, for work; she came in with 2,000.
    expect(patrons.find((p) => p.ledgerName === "Leen")?.amount).toBe(2_000);
    expect(patrons.find((p) => p.ledgerName === "Franfin SA")).toBeUndefined();
  });

  it("has a profile only for names the ledger holds, with a photo that exists", () => {
    const names = new Set(patrons.map((p) => p.ledgerName));
    for (const [name, profile] of Object.entries(PATRON_PROFILES)) {
      expect(names.has(name)).toBe(true);
      if (profile.photo) expect(fs.existsSync(path.join(__dirname, "..", "public", profile.photo))).toBe(true);
    }
  });
});
