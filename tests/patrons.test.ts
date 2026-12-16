import * as fs from "fs";
import * as path from "path";
import { parseLedger } from "@/lib/debt";
import { DONORS, PATRON_PROFILES, patronsFromLedger, tierOf } from "@/lib/patrons";

const csv = fs.readFileSync(path.join(__dirname, "fixtures", "debt-tokens.csv"), "utf8");
const ledger = parseLedger(csv, "2026-08-20T00:00:00.000Z");
const { patrons, tiers, total } = patronsFromLedger(ledger);
// The loans made since, as the ledger records them: Xavier and Friedger add to theirs, Maxim is a new patron.
const later = patronsFromLedger(
  parseLedger(
    csv.trimEnd() +
      "\n15/12/2026,MINT,Xavier,10 000 €,,Interest-free loan,,,\n15/12/2026,MINT,Friedger,10 000 €,,Interest-free loan,,,\n16/12/2026,MINT,Maxim,5 000 €,,Interest-free loan,,,\n",
    "2026-12-16T00:00:00.000Z",
  ),
);

describe("the founding patrons", () => {
  it("add up to what opened the hub", () => {
    // 66,000 of initial funding in the ledger, less BeImpact's 2,500: a donation by the bank's record.
    expect(total).toBe(63_500);
    expect(patrons).toHaveLength(16);
    expect(tiers.flatMap((t) => t.patrons)).toHaveLength(16);
    expect(tiers.reduce((s, t) => s + t.patrons.reduce((x, p) => x + p.amount, 0), 0)).toBe(63_500);
  });

  it("sit in the highest tier their contribution reaches", () => {
    expect(tierOf(10_000)).toBe(10_000);
    expect(tierOf(5_000)).toBe(5_000);
    expect(tierOf(2_500)).toBe(2_000);
    expect(tierOf(1_999)).toBeNull();
    expect(tiers.map((t) => [t.tier, t.patrons.length])).toEqual([[10_000, 2], [5_000, 5], [2_000, 9]]);
  });

  it("count only the initial funding, not later debt tokens", () => {
    // Leen holds far more today, for work; she came in with 2,000.
    expect(patrons.find((p) => p.ledgerName === "Leen")?.amount).toBe(2_000);
    expect(patrons.find((p) => p.ledgerName === "Franfin SA")).toBeUndefined();
  });

  it("lists a donor once: among the donations, not among the loans", () => {
    expect(DONORS.map((d) => [d.name, d.amount])).toEqual([["Agora", 35_000], ["BeImpact", 2_500]]);
    for (const d of DONORS) {
      expect(patrons.find((p) => p.name === d.name)).toBeUndefined();
      if (d.photo) expect(fs.existsSync(path.join(__dirname, "..", "public", d.photo))).toBe(true);
    }
  });

  it("has a profile only for names the ledger holds, with a photo that exists", () => {
    const names = new Set(later.patrons.map((p) => p.ledgerName));
    for (const [name, profile] of Object.entries(PATRON_PROFILES)) {
      expect(names.has(name)).toBe(true);
      if (profile.photo) expect(fs.existsSync(path.join(__dirname, "..", "public", profile.photo))).toBe(true);
    }
  });

  it("adds later interest-free loans, to the same patron or as a new one", () => {
    expect(later.total).toBe(88_500);
    expect(later.patrons.find((p) => p.ledgerName === "Xavier")?.amount).toBe(20_000);
    expect(later.patrons.find((p) => p.ledgerName === "Friedger")).toMatchObject({ amount: 15_000, tier: 10_000, since: "2024-05-22" });
    expect(later.patrons.find((p) => p.ledgerName === "Maxim")).toMatchObject({ name: "Maxim Berge", amount: 5_000, tier: 5_000, since: "2026-12-16" });
    expect(later.patrons).toHaveLength(17);
  });
});
