"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"

import { restoreRows, TSHIRT_ORDER_KEY, type DraftRow } from "@/lib/tshirt"

const eur = (n: number) => new Intl.NumberFormat("en-BE", { style: "currency", currency: "EUR", minimumFractionDigits: 2 }).format(n)

export interface Look {
  colour: string
  print: string
  slug: string
}

interface Props {
  unitPrice: number
  colours: readonly string[]
  sizes: readonly string[]
  maxPerLine: number
  looks: Look[]
}

/**
 * The shirts and the order: a tap on a shirt's photos picks its colour for
 * the row being edited. The order is kept in the browser (localStorage), so
 * coming back from Stripe or another page finds it as it was; the thank-you
 * page clears it.
 */
export function TshirtOrder({ unitPrice, colours, sizes, maxPerLine, looks }: Props) {
  const blank = (): DraftRow => ({ colour: colours[0], size: "", quantity: 1 })
  const [rows, setRows] = useState<DraftRow[]>([blank()])
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const restored = useRef(false)
  const count = rows.reduce((n, r) => n + r.quantity, 0)
  const current = rows[Math.min(active, rows.length - 1)]

  // Kept as it changes, once what was saved has been read (declared first, so the first render doesn't overwrite it).
  useEffect(() => {
    if (!restored.current) return
    try {
      localStorage.setItem(TSHIRT_ORDER_KEY, JSON.stringify({ rows, active }))
    } catch {}
  }, [rows, active])

  // After the first render (the server's has no storage): the order as it was left.
  useEffect(() => {
    try {
      const saved = restoreRows(localStorage.getItem(TSHIRT_ORDER_KEY), { colours, sizes, maxPerLine })
      if (saved) {
        setRows(saved.rows)
        setActive(saved.active)
      }
    } catch {}
    restored.current = true
    // Coming back with the browser's back button can show the page from its cache, with the
    // payment button still busy: let it be pressed again.
    const onShow = (e: PageTransitionEvent) => e.persisted && setBusy(false)
    addEventListener("pageshow", onShow)
    return () => removeEventListener("pageshow", onShow)
  }, [colours, sizes, maxPerLine])

  const update = (i: number, patch: Partial<DraftRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const pickColour = (colour: string) => {
    const i = Math.min(active, rows.length - 1)
    update(i, { colour })
    setError(null)
  }

  const pay = async (e: React.FormEvent) => {
    e.preventDefault()
    const missing = rows.findIndex((r) => !r.size)
    if (missing >= 0) {
      setActive(missing)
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
    <>
      <h2 className="mt-8 mb-1 text-lg font-semibold text-foreground">The shirt</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Tap a shirt to choose its colour{rows.length > 1 ? ` for shirt ${Math.min(active, rows.length - 1) + 1}` : ""}.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {looks.map((look) => {
          const selected = current?.colour === look.colour
          return (
            <button
              key={look.slug}
              type="button"
              aria-pressed={selected}
              aria-label={`${look.colour} T-shirt, ${look.print}: choose ${look.colour}`}
              onClick={() => pickColour(look.colour)}
              className={`rounded-xl bg-background p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${selected ? "border-2 border-primary" : "border border-border hover:border-primary/60"}`}
            >
              <span className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
                <span>
                  {look.colour} <span className="font-normal text-muted-foreground">· {look.print}</span>
                </span>
                {selected ? <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Selected</span> : null}
              </span>
              <span className="grid grid-cols-2 gap-2">
                {(["front", "back"] as const).map((side) => (
                  <span key={side} className="block">
                    <Image
                      src={`/images/tshirt/${look.slug}-${side}.jpg`}
                      alt={`${look.colour} Commons Hub T-shirt, ${side}${side === "front" ? ": orange circle with cream asterisk on the chest" : ": Community is immunity network print"}`}
                      width={323}
                      height={462}
                      className="aspect-square w-full rounded-lg bg-white object-cover object-[50%_20%]"
                    />
                    <span className="mt-1 block text-center text-[0.7rem] uppercase tracking-wider text-muted-foreground">{side}</span>
                  </span>
                ))}
              </span>
            </button>
          )
        })}
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-foreground">Your order</h2>
      <form onSubmit={pay} noValidate className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li
              key={i}
              onFocusCapture={() => setActive(i)}
              onPointerDown={() => setActive(i)}
              className={`grid grid-cols-[1fr_1fr_4.5rem_2.75rem] gap-2 rounded-lg ${rows.length > 1 && i === active ? "outline-2 outline-offset-4 outline-primary/40" : ""}`}
            >
              <select aria-label={`Colour of shirt ${i + 1}`} value={r.colour} onChange={(e) => update(i, { colour: e.target.value })} className={field}>
                {colours.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select aria-label={`Size of shirt ${i + 1}`} value={r.size} onChange={(e) => update(i, { size: e.target.value })} className={field}>
                <option value="">Size…</option>
                {sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <input
                aria-label={`How many of shirt ${i + 1}`}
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
                aria-label={`Remove shirt ${i + 1}`}
                disabled={rows.length === 1}
                onClick={(e) => {
                  e.stopPropagation()
                  setRows((rs) => rs.filter((_, j) => j !== i))
                  setActive((a) => (a > i ? a - 1 : a === i ? Math.max(0, i - 1) : a))
                }}
                className="h-11 rounded-lg border border-border text-lg text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-40"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            setRows((rs) => [...rs, blank()])
            setActive(rows.length)
          }}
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
    </>
  )
}

/** On the thank-you page: the order is placed, so the next visit starts afresh. */
export function ForgetTshirtOrder() {
  useEffect(() => {
    try {
      localStorage.removeItem(TSHIRT_ORDER_KEY)
    } catch {}
  }, [])
  return null
}
