/**
 * Results computed over every month's transactions, kept until a file changes.
 *
 * Pages that need all-time totals (/finance, /collectives) would otherwise
 * read and parse every month's transactions.json on every request, though
 * chb only rewrites them about once an hour. The cache key is one stat per
 * month (path and mtime) plus the category taxonomy, whose labels feed the
 * category breakdowns: a request with nothing changed parses nothing.
 */

import * as fs from "fs"
import * as path from "path"
import { tierDir, type Tier } from "./data-paths"
import { listMonths, listYears } from "./dataset"
import type { Transaction } from "@/types/transactions"
import { readMonthlyTransactions } from "./transactions"

const mtime = (file: string): string => {
  try {
    return String(fs.statSync(file).mtimeMs)
  } catch {
    return "-"
  }
}

/** What the cache depends on: every month's transactions.json of the tier, and the taxonomy. */
export function transactionsVersion(tier: Tier): string {
  // The labels always come from the public taxonomy (reports.ts).
  const parts = [`categories:${mtime(path.join(tierDir("public"), "categories.json"))}`]
  for (const year of listYears()) {
    for (const month of listMonths(year, tier)) {
      parts.push(`${year}-${month}:${mtime(path.join(tierDir(tier, year, month), "transactions.json"))}`)
    }
  }
  return parts.join("|")
}

const cache = new Map<string, { version: string; value: unknown }>()

/**
 * `compute` over all of a tier's transactions, oldest month first, computed
 * again only when one of the files changed. `name` tells results apart.
 */
export function overAllTransactions<T>(name: string, tier: Tier, compute: (transactions: Transaction[]) => T): T {
  const key = `${name}:${tier}`
  const version = transactionsVersion(tier)
  const hit = cache.get(key)
  if (hit && hit.version === version) return hit.value as T
  const transactions: Transaction[] = []
  for (const year of listYears()) {
    for (const month of listMonths(year, tier)) transactions.push(...readMonthlyTransactions(year, month, tier))
  }
  const value = compute(transactions)
  cache.set(key, { version, value })
  return value
}

/** For tests. */
export function clearTransactionsCache(): void {
  cache.clear()
}
