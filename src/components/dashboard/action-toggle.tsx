"use client"

import { Children, useEffect, useRef, useState } from "react"
import { ChevronDown } from "lucide-react"

/**
 * A compact dashboard tile (Cowork, Book a room): tap it to reveal who it's
 * for (me or a guest), tap it again to fold it back. `disabled` switches off the buttons inside,
 * not the tile itself (don't wrap it in a disabled fieldset: that would stop it unfolding).
 * From sm up it unfolds over what comes below (the tiles beside it keep their height); on a phone it pushes it down.
 * A click outside or Escape folds it back.
 */
export function ActionToggle({ icon, title, text, disabled, children }: { icon: React.ReactNode; title: string; text: string; disabled?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      // Not while a dialog it opened is up (a booking): that is outside the tile too.
      if (document.querySelector('[role="dialog"]')) return
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="dialog"]') && setOpen(false)
    document.addEventListener("pointerdown", away)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("pointerdown", away)
      document.removeEventListener("keydown", esc)
    }
  }, [open])
  return (
    <div ref={box} className={`relative flex h-full flex-col rounded-2xl border bg-card transition ${open ? "z-30 border-primary sm:rounded-b-none sm:border-b-transparent" : "border-border"}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full flex-1 items-center gap-3 rounded-2xl p-4 text-left transition hover:bg-muted/60">
        {icon}
        <span className="min-w-0 flex-1 text-lg font-bold text-foreground">{title}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="animate-in fade-in slide-in-from-top-1 px-4 pt-3 pb-5 sm:absolute sm:inset-x-[-1px] sm:top-full sm:rounded-b-2xl sm:border sm:border-t-0 sm:border-primary sm:bg-card sm:shadow-lg">
          <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
          {Children.toArray(children).length > 0 && (
            // Only the buttons are switched off (an admin viewing someone else's page): the tile still unfolds.
            <fieldset disabled={disabled} className="mt-4 flex min-w-0 flex-wrap gap-2">
              {children}
            </fieldset>
          )}
        </div>
      )}
    </div>
  )
}
