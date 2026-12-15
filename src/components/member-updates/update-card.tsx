"use client"

import { useState } from "react"
import Link from "next/link"
import { Mail, X } from "lucide-react"

import { setUpdateState } from "./updates-cookie"

/**
 * On the dashboard: the latest update to members, its title in bold until it
 * is read, with a cross to dismiss it (remembered on this device).
 */
export function MemberUpdateCard({ slug, title, summary, unread }: { slug: string; title: string; summary: string; unread: boolean }) {
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  return (
    <div className={`relative mt-6 flex items-start gap-3 rounded-2xl border p-4 pr-12 ${unread ? "border-primary/50 bg-primary/5" : "border-border bg-card"}`}>
      <Mail className={`mt-0.5 h-5 w-5 shrink-0 ${unread ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Update to members{unread && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] text-primary-foreground">New</span>}
        </p>
        <Link
          href={`/members/updates/${slug}`}
          onClick={() => setUpdateState(slug, "read")}
          className={`mt-1 block text-base leading-snug text-foreground underline-offset-2 hover:underline ${unread ? "font-bold" : "font-normal"}`}
        >
          {title}
        </Link>
        <p className="mt-1 text-sm text-muted-foreground">{summary}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          setUpdateState(slug, "dismissed")
          setHidden(true)
        }}
        aria-label="Dismiss this update"
        title="Dismiss"
        className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}
