/**
 * Project accounts: how the money in the Hub's accounts splits between the
 * projects it is fiscal host for and the Hub itself.
 *
 * Each hosted project's balance is everything tagged with it (collectives.ts:
 * all it received minus all it spent, commissions paid to the Hub included,
 * as tagged transactions). The Hub's share is what is left of the total
 * across the active accounts, so the list always adds up to that total.
 *
 * The Hub's own tagged net is kept beside it: the gap between the two is
 * money the tags do not explain (opening balances, untagged rows), shown
 * rather than hidden.
 */

import { getFinancialsOverview } from "./financials";
import { readAllMonths, summarizeCollectives, type CollectiveSummary } from "./collectives";
import { collectiveLabel } from "./reports";

export const HOST_KEY = "commonshub";

export interface ProjectAccount {
  key: string;
  label: string;
  /** Euros in minus euros out, all years. Negative: the Hub is fronting the project. */
  balance: number;
  income: number;
  expenses: number;
}

export interface ProjectAccounts {
  /** Total across the active accounts, as on /finance. */
  total: number;
  /** Hosted projects with any tagged transaction, largest balance first. */
  projects: ProjectAccount[];
  hub: {
    key: string;
    label: string;
    /** total − Σ project balances. */
    balance: number;
    /** Net of everything tagged Commons Hub, for comparison. */
    taggedNet: number;
  };
  /** hub.balance − hub.taggedNet: money the tags do not account for. */
  gap: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Split `total` between the hosted projects and the Hub (the residual). */
export function reconcileProjectAccounts(total: number, summaries: CollectiveSummary[]): ProjectAccounts {
  const host = summaries.find((s) => s.key === HOST_KEY);
  const projects = summaries
    .filter((s) => s.key !== HOST_KEY && s.transactionCount > 0)
    .map(({ key, label, balance, income, expenses }) => ({ key, label, balance, income, expenses }))
    .sort((a, b) => b.balance - a.balance || a.label.localeCompare(b.label));

  const held = projects.reduce((sum, p) => sum + p.balance, 0);
  const hubBalance = cents(total - held);
  const taggedNet = host?.balance ?? 0;

  return {
    total: cents(total),
    projects,
    hub: { key: HOST_KEY, label: host?.label ?? collectiveLabel(HOST_KEY), balance: hubBalance, taggedNet },
    gap: cents(hubBalance - taggedNet),
  };
}

/** The reconciliation from the dataset: live account balances and the public tier's tags. */
export function loadProjectAccounts(): ProjectAccounts {
  const { accounts } = getFinancialsOverview();
  const total = accounts.reduce((sum, acc) => sum + (acc.balance ?? 0), 0);
  // The figures are the same in every tier; only the rows behind them differ.
  const transactions = readAllMonths("public").flatMap((m) => m.transactions);
  return reconcileProjectAccounts(total, summarizeCollectives(transactions));
}
