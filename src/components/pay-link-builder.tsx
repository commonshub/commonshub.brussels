"use client"

import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { Check, Link2 } from "lucide-react"

import { BankTransferDetails } from "@/components/bank-transfer-details"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { epcQrPayload } from "@/lib/bank-details"
import { freeCommunication, parseAmount, structuredCommunication } from "@/lib/pay-link"

/** The link for these values: /pay?amount=…&description=…, read back by parsePayRequest. */
export function payLinkPath(amount: string, description: string): string {
  const params = new URLSearchParams()
  const a = parseAmount(amount)
  if (a) params.set("amount", a.toFixed(2).replace(/\.00$/, ""))
  if (description.trim()) params.set("description", description.trim())
  const q = params.toString()
  return q ? `/pay?${q}` : "/pay"
}

/**
 * /pay without a link: the amount and the description are typed in, the QR
 * code follows, and the address bar becomes the link to share (with a copy
 * button). Opened, that link shows the payment, filled in.
 */
export function PayLinkBuilder() {
  const [amount, setAmount] = useState("")
  const [description, setDescription] = useState("")
  const [qr, setQr] = useState("")
  const [copied, setCopied] = useState(false)

  const value = parseAmount(amount) ?? undefined
  const structured = structuredCommunication(description) ?? undefined
  // As the shared link will show it: no description, no message (not the donation default).
  const message = structured ? undefined : freeCommunication(description)
  const path = payLinkPath(amount, description)

  useEffect(() => {
    let live = true
    QRCode.toString(epcQrPayload(value, message, structured), { type: "svg", errorCorrectionLevel: "M", margin: 0 })
      .then((svg) => live && setQr(svg))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [value, message, structured])

  // The address bar is the link to share.
  useEffect(() => {
    window.history.replaceState(null, "", path)
  }, [path])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the address bar has it */
    }
  }

  return (
    <div className="mt-6 flex flex-col items-center gap-6 rounded-2xl border border-border bg-card p-6">
      <div className="grid w-full max-w-md gap-4 sm:grid-cols-[8rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="pay-amount">Amount (€)</Label>
          <Input id="pay-amount" inputMode="decimal" placeholder="50" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!amount.trim() && !value} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="pay-description">Description</Label>
          <Input id="pay-description" placeholder="What it's for" maxLength={140} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {amount.trim() && !value && <p className="text-sm text-destructive sm:col-span-2">An amount in euros, like 50 or 12.50.</p>}
      </div>
      <div className="w-48 rounded-xl bg-white p-3" role="img" aria-label="QR code for your banking app, with every detail filled in" dangerouslySetInnerHTML={{ __html: qr }} />
      <BankTransferDetails amountEur={value} message={message} structured={structured} />
      <div className="flex w-full max-w-md flex-col items-center gap-2 border-t border-border pt-4">
        <p className="w-full break-all text-center font-mono text-xs text-muted-foreground">commonshub.brussels{path}</p>
        <Button type="button" onClick={copyLink}>
          {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
          {copied ? "Link copied" : "Copy the link to share"}
        </Button>
      </div>
    </div>
  )
}
