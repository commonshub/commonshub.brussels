"use client"

import { useState } from "react"

const eur = (n: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR", minimumFractionDigits: 2 }).format(n)

interface Row {
  colour: string
  size: string
  quantity: number
}

/** The shirts to order, mixed colours and sizes; Stripe asks for the name, email and address. */
export function TshirtOrder({ unitPrice, colours, sizes, maxPerLine }: { unitPrice: number; colours: readonly string[]; sizes: readonly string[]; maxPerLine: number }) {
  const [rows, setRows] = useState<Row[]>([{ colour: colours[0], size: "", quantity: 1 }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const count = rows.reduce((n, r) => n + r.quantity, 0)

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  const pay = async (e: React.FormEvent) => {
    e.preventDefault()
    const missing = rows.findIndex((r) => !r.size)
    if (missing >= 0) {
      setError(rows.length === 1 ? "Please choose a size." : `Please choose a size for every shirt (row ${missing + 1}).`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/tshirt/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: rows }) })
      const data = (await res.json()) as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error || "Could not start the payment")
      window.location.href = data.url
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment")
      setBusy(false)
    }
  }

  const field = "h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
  return (
    <form onSubmit={pay} noValidate className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
      <ul className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-[1fr_1fr_4.5rem_2.75rem] gap-2">
            <select aria-label="Colour" value={r.colour} onChange={(e) => update(i, { colour: e.target.value })} className={field}>
              {colours.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select aria-label="Size" value={r.size} onChange={(e) => update(i, { size: e.target.value })} className={field}>
              <option value="">Size…</option>
              {sizes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <input
              aria-label="How many"
              type="number"
              inputMode="numeric"
              min={1}
              max={maxPerLine}
              value={r.quantity}
              onChange={(e) => update(i, { quantity: Math.max(1, Math.min(maxPerLine, Math.floor(Number(e.target.value)) || 1)) })}
              className={`${field} tabular-nums`}
            />
            <button
              type="button"
              aria-label="Remove this shirt"
              disabled={rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              className="h-11 rounded-lg border border-border text-lg text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-40"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setRows((rs) => [...rs, { colour: colours[0], size: "", quantity: 1 }])}
        className="h-11 rounded-lg border border-dashed border-border text-sm font-medium text-foreground hover:border-primary hover:text-primary"
      >
        + Add another shirt
      </button>
      <p className="text-xs text-muted-foreground">Mix colours and sizes in one order. Pickup only at the Hub: we do not ship.</p>
      <div className="mt-1 flex items-baseline justify-between border-t border-dashed border-border pt-3">
        <span className="text-sm text-muted-foreground">
          {count} {count === 1 ? "shirt" : "shirts"}
        </span>
        <b className="text-2xl tabular-nums text-foreground">{eur(count * unitPrice)}</b>
      </div>
      <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60">
        {busy ? "Opening the payment…" : `Pay ${eur(count * unitPrice)}`}
      </button>
      <p className="text-xs text-muted-foreground">Card, Bancontact or SEPA. Stripe asks for your name, email and address for the invoice.</p>
      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}
