"use client"

import { useEffect, useRef, useState } from "react"
import { Building2, Loader2, X } from "lucide-react"

import { Field } from "@/components/booking/room-fields"
import { post, type Org } from "@/components/dashboard/euro-payment"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

type Company = { id: number; name: string; vat: string | null }
type Vies = { state: "idle" | "checking" | "down" } | { state: "done"; valid: boolean; name?: string; address?: { street?: string; zip?: string; city?: string; country?: string } }

const VAT_RE = /^[A-Z]{2}[A-Z0-9]{2,13}$/
const cleanVat = (v: string) => v.replace(/[\s.\-]/g, "").toUpperCase()
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/**
 * Someone to book for, in a modal (cancel and nothing in the booking is lost): their name and
 * email, and their organisation if any, picked from the organisations in our books or new (then
 * its VAT number, checked on VIES). With an organisation, we invoice it and they're its contact
 * (the member isn't); without, we invoice them.
 */
export function PartnerDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: (org: Org) => void }) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [orgText, setOrgText] = useState("")
  const [picked, setPicked] = useState<Company | null>(null)
  const [hits, setHits] = useState<Company[]>([])
  const [showHits, setShowHits] = useState(false)
  const [active, setActive] = useState(-1)
  const [vat, setVat] = useState("")
  const [vies, setVies] = useState<Vies>({ state: "idle" })
  const [address, setAddress] = useState({ street: "", zip: "", city: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const orgInput = useRef<HTMLInputElement>(null)

  // A fresh form every time it opens.
  useEffect(() => {
    if (!open) return
    setName("")
    setEmail("")
    setOrgText("")
    setPicked(null)
    setHits([])
    setVat("")
    setVies({ state: "idle" })
    setAddress({ street: "", zip: "", city: "" })
    setError(null)
  }, [open])

  // The organisations in our books matching what they type (the bot answers from memory).
  useEffect(() => {
    if (picked || orgText.trim().length < 2) return setHits([])
    let stale = false
    const t = setTimeout(() => {
      post("companies", { q: orgText.trim() })
        .then((r: { companies: Company[] }) => !stale && (setHits(r.companies), setActive(-1)))
        .catch(() => !stale && setHits([]))
    }, 150)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [orgText, picked])

  // A new organisation's VAT number: its registered name and address from VIES.
  const vatNumber = cleanVat(vat)
  useEffect(() => {
    if (picked || !VAT_RE.test(vatNumber)) return setVies({ state: "idle" })
    let stale = false
    setVies({ state: "checking" })
    const t = setTimeout(() => {
      post("vat", { vat: vatNumber })
        .then((r: { result: { valid: boolean; name?: string; address?: { street?: string; zip?: string; city?: string; country?: string } } }) => {
          if (stale) return
          setVies({ state: "done", ...r.result })
          const a = r.result.address
          if (r.result.valid && a?.street && a.city) setAddress({ street: a.street, zip: a.zip ?? "", city: a.city })
        })
        .catch(() => !stale && setVies({ state: "down" }))
    }, 400)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [vatNumber, picked])

  const newOrg = !picked && orgText.trim() !== ""
  const viesAddress = vies.state === "done" && vies.valid && !!vies.address?.street && !!vies.address?.city
  const askAddress = newOrg && VAT_RE.test(vatNumber) && (vies.state === "down" || (vies.state === "done" && vies.valid && !viesAddress))

  function pick(c: Company) {
    setPicked(c)
    setOrgText(c.name)
    setShowHits(false)
    setHits([])
  }

  async function save() {
    setError(null)
    if (!name.trim()) return setError("What's their name?")
    if (!EMAIL_RE.test(email.trim())) return setError("Give their email address: we send them how to get in.")
    if (newOrg) {
      if (!VAT_RE.test(vatNumber)) return setError("Give the organisation's VAT number (e.g. BE0123456789): we need it to invoice them.")
      if (vies.state === "checking") return setError("Checking the VAT number…")
      if (vies.state === "done" && !vies.valid) return setError("That VAT number isn't valid on VIES (the EU's VAT check).")
      if (askAddress && (!address.street.trim() || !address.zip.trim() || !address.city.trim())) return setError("Give the organisation's address: street, postcode and city.")
    }
    setBusy(true)
    try {
      const { org } = (await post("partner", {
        name: name.trim(),
        email: email.trim(),
        ...(picked ? { orgId: String(picked.id) } : {}),
        ...(newOrg ? { orgName: orgText.trim(), vat: vatNumber, street: address.street, zip: address.zip, city: address.city, country: vatNumber.slice(0, 2) === "EL" ? "GR" : vatNumber.slice(0, 2) } : {}),
      })) as { org: Org }
      onSaved(org)
      onOpenChange(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Book for someone</DialogTitle>
          <DialogDescription>With an organisation, we invoice the organisation and they&apos;re its contact (you don&apos;t become one). Without, we invoice them.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <Field id="partner-name" label="Name">
            <Input id="partner-name" value={name} maxLength={60} autoComplete="off" autoFocus onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="partner-email" label="Email" hint="We send them how to get in, and you're in cc.">
            <Input id="partner-email" type="email" value={email} maxLength={200} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
          </Field>

          <div className="relative">
            <Field id="partner-org" label="Organisation (optional)">
              {picked ? (
                <div className="flex items-center gap-2 rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm">
                  <Building2 className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">{picked.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{picked.vat || "No VAT number"} · in our books</span>
                  </span>
                  <button type="button" aria-label="Another organisation" className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => (setPicked(null), setOrgText(""), setTimeout(() => orgInput.current?.focus(), 0))}>
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <Input
                  id="partner-org"
                  ref={orgInput}
                  value={orgText}
                  maxLength={120}
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showHits && hits.length > 0}
                  aria-controls="partner-org-hits"
                  placeholder="Start typing to find it"
                  onChange={(e) => (setOrgText(e.target.value), setShowHits(true))}
                  onFocus={() => setShowHits(true)}
                  onBlur={() => setTimeout(() => setShowHits(false), 150)}
                  onKeyDown={(e) => {
                    if (!showHits || !hits.length) return
                    if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => Math.min(i + 1, hits.length - 1)))
                    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)))
                    else if (e.key === "Enter" && active >= 0) (e.preventDefault(), pick(hits[active]))
                    else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setShowHits(false))
                  }}
                />
              )}
            </Field>
            {!picked && showHits && hits.length > 0 && (
              <ul id="partner-org-hits" role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-lg">
                {hits.map((c, i) => (
                  <li key={c.id} role="option" aria-selected={i === active}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)} className={`block w-full rounded px-2 py-1.5 text-left text-sm ${i === active ? "bg-muted" : "hover:bg-muted"}`}>
                      <span className="block truncate text-foreground">{c.name}</span>
                      {c.vat && <span className="block truncate text-xs text-muted-foreground">{c.vat}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {newOrg && (
            <div className="space-y-3 rounded-xl bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">A new organisation for us.</p>
              <Field id="partner-vat" label="Its VAT number" hint="Needed to invoice the organisation.">
                <Input id="partner-vat" value={vat} maxLength={20} autoComplete="off" placeholder="e.g. BE0123456789" onChange={(e) => setVat(e.target.value.toUpperCase())} />
              </Field>
              {vies.state === "checking" && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" /> Checking on VIES…
                </p>
              )}
              {vies.state === "done" && !vies.valid && <p className="text-xs text-destructive">That VAT number isn&apos;t valid on VIES (the EU&apos;s VAT check).</p>}
              {viesAddress && vies.state === "done" && (
                <p className="text-xs text-muted-foreground">
                  Registered{vies.name ? ` as ${vies.name}` : ""}: {[vies.address?.street, [vies.address?.zip, vies.address?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                </p>
              )}
              {askAddress && (
                <>
                  <p className="text-xs text-muted-foreground">{vies.state === "down" ? "The EU's VAT check isn't answering: give its address." : "VIES has no address for it: give its address."}</p>
                  <Field id="partner-street" label="Street and number">
                    <Input id="partner-street" value={address.street} maxLength={120} onChange={(e) => setAddress({ ...address, street: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-[7rem_1fr] gap-3">
                    <Field id="partner-zip" label="Postcode">
                      <Input id="partner-zip" value={address.zip} maxLength={12} onChange={(e) => setAddress({ ...address, zip: e.target.value })} />
                    </Field>
                    <Field id="partner-city" label="City">
                      <Input id="partner-city" value={address.city} maxLength={80} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
                    </Field>
                  </div>
                </>
              )}
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
