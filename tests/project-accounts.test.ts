/**
 * @jest-environment node
 *
 * /finance "Balances by project": the total across accounts splits into each
 * hosted project's tagged balance plus the Hub's share (what is left), so
 * the list always adds up; the Hub's tagged net is kept beside it as a gap.
 */

import { describe, expect, test } from "@jest/globals";
import { summarizeCollectives } from "../src/lib/collectives";
import { reconcileProjectAccounts } from "../src/lib/project-accounts";
import { projectAccountsMarkdown } from "../src/lib/opendata-markdown";
import type { Transaction } from "../src/types/transactions";

let seq = 0;
function tx(collective: string, type: Transaction["type"], amount: number, metadata: Transaction["metadata"] = {}): Transaction {
  seq++;
  return {
    id: `test:tx:${seq}`,
    provider: "etherscan",
    chain: null,
    accountId: "kbc",
    accountSlug: "kbc",
    accountName: "KBC",
    counterpartyId: null,
    currency: "EUR",
    value: String(amount),
    amount,
    netAmount: amount,
    grossAmount: amount,
    normalizedAmount: amount,
    fee: 0,
    type,
    timestamp: Date.UTC(2025, 0, 15) / 1000,
    metadata: { collective, category: "donation", ...metadata },
  };
}

describe("project accounts", () => {
  const rows: Transaction[] = [
    tx("openletter", "CREDIT", 1000),
    tx("openletter", "DEBIT", -250.5, { category: "consulting" }),
    // A commission paid to the Hub: out of the project, into the Hub.
    tx("openletter", "DEBIT", -100, { category: "commission" }),
    tx("commonshub", "CREDIT", 100, { category: "commission" }),
    tx("genesis", "DEBIT", -40, { category: "consulting" }),
    tx("commonshub", "CREDIT", 500),
    // Not counted anywhere: opening balance.
    tx("commonshub", "CREDIT", 2000, { category: "opening_balance" }),
  ];
  const total = 3209.5;
  const result = reconcileProjectAccounts(total, summarizeCollectives(rows));

  test("lists only projects with transactions, without the host, largest balance first", () => {
    expect(result.projects.map((p) => [p.key, p.balance])).toEqual([
      ["openletter", 649.5],
      ["genesis", -40],
    ]);
  });

  test("the Hub's share is what is left, so the rows add up to the total", () => {
    expect(result.hub.balance).toBe(2600);
    const sum = result.hub.balance + result.projects.reduce((s, p) => s + p.balance, 0);
    expect(Math.round(sum * 100) / 100).toBe(total);
  });

  test("keeps the Hub's tagged net beside its share and the gap between them", () => {
    expect(result.hub.taggedNet).toBe(600);
    expect(result.gap).toBe(2000);
  });

  test("no hosted project: nothing to show", () => {
    const hubOnly = reconcileProjectAccounts(500, summarizeCollectives([tx("commonshub", "CREDIT", 500)]));
    expect(hubOnly.projects).toEqual([]);
    expect(hubOnly.hub.balance).toBe(500);
    expect(hubOnly.gap).toBe(0);
    expect(projectAccountsMarkdown(hubOnly)).toBe("");
  });

  test("markdown lists the host, every project and the total", () => {
    const md = projectAccountsMarkdown(result);
    expect(md).toContain("## Balances by project");
    expect(md).toContain("| Commons Hub (host, what is left) | €2,600.00 |");
    expect(md).toContain("| Open Letter | €649.50 | €1,000.00 | €350.50 |");
    expect(md).toContain("| Genesis | -€40.00 |");
    expect(md).toContain("**€3,209.50**");
  });
});
