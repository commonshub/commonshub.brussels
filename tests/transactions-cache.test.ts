/**
 * @jest-environment node
 */
import fs from "fs"
import os from "os"
import path from "path"
import { afterAll, describe, expect, jest, test } from "@jest/globals"

// DATA_DIR is read when data-paths loads: point it at a scratch dataset first.
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "chb-cache-"))
process.env.DATA_DIR = DIR

const write = (year: string, month: string, amounts: number[], mtime: Date) => {
  const dir = path.join(DIR, year, month, "public")
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, "transactions.json")
  fs.writeFileSync(file, JSON.stringify({ transactions: amounts.map((amount, i) => ({ id: `${year}${month}-${i}`, amount })) }))
  fs.utimesSync(file, mtime, mtime)
}

afterAll(() => fs.rmSync(DIR, { recursive: true, force: true }))

describe("overAllTransactions", () => {
  test("computes once, and again only when a month's file changes or a month appears", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { overAllTransactions } = require("@/lib/transactions-cache") as typeof import("@/lib/transactions-cache")
    write("2026", "10", [1, 2], new Date("2026-11-01T00:00:00Z"))
    write("2026", "11", [3], new Date("2026-12-01T00:00:00Z"))
    const sum = jest.fn((txs: Array<{ amount: number }>) => txs.reduce((s, t) => s + t.amount, 0))

    expect(overAllTransactions("sum", "public", sum)).toBe(6)
    expect(overAllTransactions("sum", "public", sum)).toBe(6)
    expect(sum).toHaveBeenCalledTimes(1)

    write("2026", "11", [3, 10], new Date("2026-12-15T00:00:00Z"))
    expect(overAllTransactions("sum", "public", sum)).toBe(16)
    write("2026", "12", [100], new Date("2026-12-15T00:00:00Z"))
    expect(overAllTransactions("sum", "public", sum)).toBe(116)
    expect(sum).toHaveBeenCalledTimes(3)

    // Another name is another result, over the same files.
    expect(overAllTransactions("count", "public", (txs) => txs.length)).toBe(5)
  })
})
