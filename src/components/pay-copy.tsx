"use client"

import { useState } from "react"
import { Check, Copy, Link2 } from "lucide-react"

import { Button } from "@/components/ui/button"

function useCopied(): [boolean, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false)
  return [
    copied,
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch {
        /* nothing to copy to */
      }
    },
  ]
}

/** Under the QR code, small: its data (EPC069-12), for banking apps that read it from the clipboard. */
export function CopyQrData({ payload }: { payload: string }) {
  const [copied, copy] = useCopied()
  return (
    <button type="button" onClick={() => copy(payload)} className="-mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
      {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy QR code data for banking app"}
    </button>
  )
}

/** Copies the link to this payment page: `path` when given (the builder's), else the current address. */
export function CopyLinkButton({ path, label = "Copy link" }: { path?: string; label?: string }) {
  const [copied, copy] = useCopied()
  return (
    <Button type="button" variant="outline" onClick={() => copy(path ? `${window.location.origin}${path}` : window.location.href)}>
      {copied ? <Check className="h-4 w-4 text-green-600" /> : <Link2 className="h-4 w-4" />}
      {copied ? "Link copied" : label}
    </Button>
  )
}
