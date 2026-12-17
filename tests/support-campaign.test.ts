import * as fs from "fs";
import * as path from "path";
import { parseLedger } from "@/lib/debt";
import { campaignLoans, campaignMonths, campaignProgress, campaignSales, type CampaignTx } from "@/lib/support-campaign";

const csv = fs.readFileSync(path.join(__dirname, "fixtures", "debt-tokens.csv"), "utf8");
const ledger = parseLedger(
  csv.trimEnd() +
    "\n15/12/2026,MINT,Xavier,10 000 €,,Interest-free loan,,,\n15/12/2026,MINT,Friedger,10 000 €,,Interest-free loan,,,\n16/12/2026,MINT,Maxim,5 000 €,,Interest-free loan,,,\n16/12/2026,MINT,Leen,1 500 €,,December 2026,,,\n",
  "2026-12-17T00:00:00.000Z",
);

// 17 December 2026, Brussels.
const at = (day: number, hour = 12) => Date.UTC(2026, 11, day, hour - 1) / 1000;
const shirt = (id: string, shirts: number): CampaignTx => ({
  id, accountSlug: "stripe", type: "CREDIT", currency: "EUR", amount: 35 * shirts, timestamp: at(12),
  metadata: { category: "donation", product: "Commons Hub T-shirt: Cream, L", shirts: String(shirts) },
});
const membership = (id: string, amount: number, day: number, currency = "EUR"): CampaignTx => ({
  id, accountSlug: "kbc", type: "CREDIT", currency, amount, timestamp: at(day), tags: [["category", "membership"]],
});

describe("the support campaign", () => {
  it("counts the interest-free loans made since the update to members, not the earlier ones or work tokens", () => {
    expect(campaignLoans(ledger)).toEqual([
      { name: "Friedger Müffke", amount: 10_000 },
      { name: "Xavier Damman", amount: 10_000 },
      { name: "Maxim Berge", amount: 5_000 },
    ]);
  });

  it("counts every T-shirt sold, and the yearly memberships paid since the start, once each", () => {
    const txs = [
      shirt("a", 1), shirt("b", 2), shirt("b", 2), // the same payment twice in a month's file
      membership("m1", 200, 16, "EURe"),
      membership("m2", 10, 16), // monthly: the usual income
      membership("m3", 100, 14), // before the update
      { ...membership("m4", 150, 16), metadata: { excluded: true } },
      { ...membership("m5", -150, 16) },
    ];
    expect(campaignSales(txs)).toEqual({ shirts: 3, shirtsAmount: 105, memberships: 1, membershipsAmount: 200 });
  });

  it("adds it all up against the goal", () => {
    const p = campaignProgress(ledger, [shirt("a", 18), membership("m1", 200, 16)]);
    expect(p).toMatchObject({ goal: 63_000, loansTotal: 25_000, shirts: 18, shirtsAmount: 630, memberships: 1, membershipsAmount: 200, total: 25_830 });
  });

  it("reads every month from the start to now", () => {
    expect(campaignMonths(new Date("2026-12-17T12:00:00Z"))).toEqual([["2026", "12"]]);
    expect(campaignMonths(new Date("2027-02-01T12:00:00Z"))).toEqual([["2026", "12"], ["2027", "01"], ["2027", "02"]]);
  });
});
