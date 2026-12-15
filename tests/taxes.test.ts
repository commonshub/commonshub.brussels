import { describe, expect, test } from "@jest/globals"
import settings from "@/settings/settings.json"
import { type PendingTax, type TaxRule, type VatPeriod, classifyTaxPayment, explorerTxUrl, matchVatPayments, openPending, summarizeTaxes, vatQuarterOf, vatRow, vatTotals } from "@/lib/taxes"

const TAXES = (settings as unknown as { taxes: { rules: TaxRule[]; pending: PendingTax[] } }).taxes
const RULES = TAXES.rules
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
const tx = (id: string, iso: string, amount: number, description: string, category: string | null = null) => ({
  id,
  timestamp: at(iso),
  amount,
  metadata: { description, category },
})

// The tax movements in the public transactions on production, as of September 2026.
const PRODUCTION = [
  tx("a", "2024-08-20T10:00:00Z", -7450.05, "CHB Propery tax Expense 215757"),
  tx("b", "2024-08-20T10:05:00Z", -4981.24, "CHB Office space tax Expense 215758"),
  tx("c", "2025-03-12T10:00:00Z", 11712.49, "0804.505.132 REMBOURSEMENT TVA 4E TRIM 2024", "vat"),
  tx("d", "2025-09-10T10:00:00Z", -13174.98, "CHB precompte immobilier 2025 expense 264830"),
  tx("e", "2026-04-15T10:00:00Z", -4401.71, "+++080/4505/13233+++ VAT 2026/Q1"),
  tx("f", "2026-07-15T10:00:00Z", -8152.21, "+++080/4505/13233+++"),
  // KBC renders the same structured reference with asterisks.
  tx("g", "2025-04-10T10:00:00Z", -3288.22, "***080/4505/13233***"),
  tx("h", "2025-05-10T10:00:00Z", -1, "***080/4505/13233***"),
  tx("i", "2025-10-10T10:00:00Z", -2824.49, "***080/4505/13233***"),
]

describe("tax payments", () => {
  test("recognised by description, paid positive and refunds negative", () => {
    const payments = PRODUCTION.map((t) => classifyTaxPayment(t, RULES)!)
    expect(payments.map((p) => [p.level, p.amount])).toEqual([
      ["regional", 7450.05],
      ["local", 4981.24],
      ["federal", -11712.49],
      ["regional", 13174.98],
      ["federal", 4401.71],
      ["federal", 8152.21],
      ["federal", 3288.22],
      ["federal", 1],
      ["federal", 2824.49],
    ])
    expect(payments[3].taxYear).toBe(2025)
  })

  test("the office tax reimbursed to XL Collective in EURe, singular or plural", () => {
    // Monerium memos on the Gnosis checking account, September and November 2026.
    const sept = classifyTaxPayment(tx("x1", "2026-09-30T10:00:00Z", -12603.84, "Taxe communale 2025 CHB", "taxes"), RULES)!
    const nov = classifyTaxPayment(tx("x2", "2026-11-30T10:00:00Z", -12917.78, "Reimbursement Taxes Communales 2026 CHB"), RULES)!
    expect([sept.kind, sept.taxYear, sept.amount]).toEqual(["office-tax", 2025, 12603.84])
    expect([nov.kind, nov.taxYear, nov.amount]).toEqual(["office-tax", 2026, 12917.78])
    expect(openPending(TAXES.pending, [sept, nov], RULES, "2026-12-15").filter((b) => b.kind === "office-tax")).toEqual([])
  })

  test("Stripe's tax-service fee and ordinary payments are not taxes", () => {
    expect(classifyTaxPayment(tx("s", "2024-08-05T10:00:00Z", -0.05, "Automatic Taxes (2024-08-05): Automatic tax", "stripe_fee"), RULES)).toBeNull()
    expect(classifyTaxPayment(tx("r", "2026-08-01T10:00:00Z", -6546.76, "Rent August 2026"), RULES)).toBeNull()
    expect(classifyTaxPayment(tx("k", "2025-12-31T10:00:00Z", -45, "CHARGE KBC BRUSSELS BUSINESS PRO PART SUBJECT TO VAT : 26,52"), RULES)).toBeNull()
  })

  test("a VAT payment names its quarter only when its description does", () => {
    expect(vatQuarterOf("+++080/4505/13233+++ VAT 2026/Q1")).toBe("2026-Q1")
    expect(vatQuarterOf("0804.505.132 REMBOURSEMENT TVA 4E TRIM 2024")).toBe("2024-Q4")
    // Not guessed from the date: quarters get settled late and in parts.
    expect(vatQuarterOf("***080/4505/13233***")).toBeNull()
  })

  test("the totals add up, per level and overall", () => {
    const summary = summarizeTaxes(PRODUCTION.map((t) => classifyTaxPayment(t, RULES)!))
    expect(Object.fromEntries(summary.levels.map((l) => [l.level, l.total]))).toEqual({
      local: 4981.24,
      regional: 20625.03,
      federal: 6955.14,
    })
    expect(summary.total).toBe(32561.41)
    expect(summary.total).toBe(Math.round(summary.levels.reduce((s, l) => s + l.total, 0) * 100) / 100)
    expect(summary.since).toBe("2024-08-20")
  })
})

describe("pending bills", () => {
  const payments = PRODUCTION.map((t) => classifyTaxPayment(t, RULES)!)
  const today = "2026-11-04"

  test("the bills in settings are listed with their level, and summed apart from what is paid", () => {
    const open = openPending(TAXES.pending, payments, RULES, today)
    expect(open.map((b) => [b.level, b.label, b.taxYear, b.amount])).toEqual([
      ["local", "Office tax", 2025, 12603.84],
      ["local", "Office tax", 2026, 12917.78],
      ["regional", "Property tax", 2026, 15191.69],
      ["regional", "Non-residential surfaces tax", 2026, 2653.48],
    ])
    // The owner's letter of 27 September 2026, our column: 43,366.79. Its
    // non-residential line reads 3,653.48, but only 2,653.48 adds up, to the
    // line's total (7,398.80 with the other tenant's 4,745.32) and to the column's.
    const summary = summarizeTaxes(payments, open)
    expect(summary.pendingTotal).toBe(43366.79)
    expect(summary.total).toBe(32561.41) // pending never counts as paid
    // The headline on /taxes: what was paid plus the claims still to pay.
    expect(summary.totalWithPending).toBe(75928.2)
    expect(summary.levels.find((l) => l.level === "local")!.pendingTotal).toBe(25521.62)
  })

  test("the office taxes are due in quarters: two of them by 4 November", () => {
    const office2026 = openPending(TAXES.pending, payments, RULES, today).find((b) => b.kind === "office-tax" && b.taxYear === 2026)!
    expect(office2026.overdue).toBe(6458.89)
    expect(openPending(TAXES.pending, payments, RULES, "2026-09-30").every((b) => b.overdue === 0)).toBe(true)
  })

  test("the 2025 office tax, paid in September 2026 as \"Taxe communale 2025\", is settled", () => {
    const paid = classifyTaxPayment(tx("j", "2026-09-25T10:00:00Z", -12603.84, "Taxe communale 2025 CHB"), RULES)!
    expect([paid.kind, paid.taxYear]).toEqual(["office-tax", 2025])
    const open = openPending(TAXES.pending, [...payments, paid], RULES, today)
    expect(open.map((b) => `${b.kind} ${b.taxYear}`)).toEqual(["office-tax 2026", "property-tax 2026", "non-residential-tax 2026"])
    expect(summarizeTaxes([...payments, paid], open).pendingTotal).toBe(30762.95)
    // The 2025 property tax payment already on the books settles nothing pending.
    expect(openPending([{ kind: "property-tax", taxYear: 2025, amount: 1 }], payments, RULES, today)).toEqual([])
  })

  test("a part payment leaves the rest to pay", () => {
    const quarter = classifyTaxPayment(tx("q", "2026-10-02T10:00:00Z", -3229.45, "Taxe communale 2026 1/4"), RULES)!
    const office2026 = openPending(TAXES.pending, [...payments, quarter], RULES, today).find((b) => b.kind === "office-tax" && b.taxYear === 2026)!
    expect([office2026.billed, office2026.amount, office2026.overdue]).toEqual([12917.78, 9688.33, 3229.44])
  })

  test("the non-residential surfaces tax is regional", () => {
    expect(classifyTaxPayment(tx("n", "2026-12-01T10:00:00Z", -2653.48, "Taxe régionale surfaces non résidentielles 2026"), RULES)).toMatchObject({ kind: "non-residential-tax", level: "regional", taxYear: 2026 })
  })
})

describe("VAT returns", () => {
  // Shaped like a period of latest/vat.json, with the totals of Q2 2026.
  const q2: VatPeriod = {
    period: "2026-Q2",
    year: 2026,
    quarter: 2,
    from: "2026-04-01",
    to: "2026-06-30",
    amendments: 1,
    grids: { "00": 2030, "02": 7730.11, "03": 47843.76, "48": 2919.63, "81": 1000, "82": 16889.35 },
    totals: { outputVat: 15027.64, inputVat: 3248.91, due: 11778.73, credit: 0, net: 11778.73, consistent: true },
  }

  test("a row sums sales and purchases from the grids and keeps the return's own totals", () => {
    expect(vatRow(q2)).toEqual({
      period: "2026-Q2",
      label: "2026 Q2",
      sales: 54684.24,
      purchases: 17889.35,
      outputVat: 15027.64,
      inputVat: 3248.91,
      net: 11778.73,
      corrected: true,
    })
  })
})

describe("which payment settled which VAT return", () => {
  // The nine returns and six VAT movements on production, September 2026.
  const period = (period: string, to: string, net: number): VatPeriod => ({
    period,
    year: Number(period.slice(0, 4)),
    quarter: Number(period.slice(-1)),
    from: "",
    to,
    amendments: 0,
    grids: {},
    totals: { outputVat: 0, inputVat: 0, due: Math.max(net, 0), credit: Math.max(-net, 0), net, consistent: true },
  })
  const periods = [
    period("2024-Q2", "2024-06-30", -472.58),
    period("2024-Q3", "2024-09-30", -7313.61),
    period("2024-Q4", "2024-12-31", -11712.49),
    period("2025-Q1", "2025-03-31", 3288.22),
    period("2025-Q2", "2025-06-30", -3695.54),
    period("2025-Q3", "2025-09-30", 2824.49),
    period("2025-Q4", "2025-12-31", 5644.59),
    period("2026-Q1", "2026-03-31", 4401.77),
    period("2026-Q2", "2026-06-30", 11778.73),
  ]
  const payments = [
    tx("c", "2025-03-31T10:00:00Z", 11712.49, "0804.505.132 REMBOURSEMENT TVA 4E TRIM 2024", "vat"),
    tx("g", "2025-04-25T10:00:00Z", -3288.22, "***080/4505/13233***"),
    tx("h", "2025-05-23T10:00:00Z", -1, "***080/4505/13233***"),
    tx("i", "2025-10-25T10:00:00Z", -2824.49, "***080/4505/13233***"),
    tx("ethereum:100:tx:0x4b1b760f0428b3c4634b9ef669bc5dccdd6abebb5e", "2026-04-28T10:00:00Z", -4401.71, "+++080/4505/13233+++ VAT 2026/Q1"),
    tx("f", "2026-07-25T10:00:00Z", -8152.21, "+++080/4505/13233+++"),
  ].map((t) => classifyTaxPayment(t, RULES)!)

  test("each return shows how it was settled, and nothing is guessed", () => {
    const { byPeriod, unmatched } = matchVatPayments(periods, payments)
    const view = Object.fromEntries([...byPeriod].map(([p, s]) => [p, [s.status, s.payments.map((x) => x.id), s.status === "partial" ? s.missing : undefined]]))
    expect(view).toEqual({
      "2024-Q2": ["none", [], undefined], // a credit never refunded: carried forward
      "2024-Q3": ["none", [], undefined],
      "2024-Q4": ["settled", ["c"], undefined], // refunded, quarter named in French
      "2025-Q1": ["settled", ["g"], undefined], // same amount
      "2025-Q2": ["none", [], undefined],
      "2025-Q3": ["settled", ["i"], undefined],
      "2025-Q4": ["none", [], undefined], // due, no payment in our accounts
      "2026-Q1": ["settled", ["ethereum:100:tx:0x4b1b760f0428b3c4634b9ef669bc5dccdd6abebb5e"], undefined], // named, 6 cents off
      "2026-Q2": ["partial", ["f"], 3626.52], // paid within two months, not in full
    })
    expect(unmatched.map((p) => [p.id, p.amount])).toEqual([["h", 1]])
  })

  test("the public tier hides bank descriptions: the category still says it is VAT", () => {
    const p = classifyTaxPayment(tx("k", "2025-03-12T10:00:00Z", 11712.49, "", "vat"), RULES)!
    expect([p.kind, p.amount, p.quarter]).toEqual(["vat", -11712.49, undefined])
    expect(classifyTaxPayment(tx("l", "2025-03-12T10:00:00Z", 50, "", "rental"), RULES)).toBeNull()
    const { byPeriod } = matchVatPayments(periods, [p])
    expect(byPeriod.get("2024-Q4")?.status).toBe("settled") // same amount, after the quarter
  })

  test("one refund for two credits in a row settles both", () => {
    const refund = classifyTaxPayment(tx("r", "2024-12-10T10:00:00Z", 7786.19, "", "vat"), RULES)!
    const { byPeriod, unmatched } = matchVatPayments(periods, [refund, ...payments])
    expect(unmatched.map((p) => p.id)).toEqual(["h"])
    for (const [q, share] of [["2024-Q2", -472.58], ["2024-Q3", -7313.61]] as const) {
      const s = byPeriod.get(q)!
      expect(s.status).toBe("settled")
      expect(s.payments.map((x) => [x.id, x.amount])).toEqual([["r", share]])
    }
    expect(byPeriod.get("2024-Q4")!.payments.map((x) => x.id)).toEqual(["c"])
  })

  test("on-chain payments link to the explorer, bank transfers do not", () => {
    expect(explorerTxUrl("ethereum:100:tx:0x4b1b760f0428b3c4634b9ef669bc5dccdd6abebb5e")).toBe(
      "https://gnosisscan.io/tx/0x4b1b760f0428b3c4634b9ef669bc5dccdd6abebb5e",
    )
    expect(explorerTxUrl("iban:be46734072238636:tx:23371")).toBeNull()
  })

  test("the table's total row adds up the returns", () => {
    expect(vatTotals(periods.map(vatRow)).net).toBe(4743.58)
  })
})


describe("payroll", () => {
  it("adds withholding tax and social security (less the first-hire reduction), per year and in all", () => {
    const { payrollTotals } = jest.requireActual("@/lib/taxes") as typeof import("@/lib/taxes")
    const settings = jest.requireActual("@/settings/settings.json") as { taxes: { payroll: import("@/lib/taxes").PayrollConfig } }
    const t = payrollTotals(settings.taxes.payroll)
    expect(t.rows).toEqual([
      { year: 2024, withholdingTax: 583.13, socialSecurity: 1495.76, total: 2078.89 },
      { year: 2025, withholdingTax: 7501.76, socialSecurity: 8551.17, total: 16052.93 },
    ])
    expect(t).toMatchObject({ withholdingTax: 8084.89, socialSecurity: 10046.93, total: 18131.82 })
    expect(payrollTotals(undefined)).toEqual({ rows: [], withholdingTax: 0, socialSecurity: 0, total: 0 })
  })
})
