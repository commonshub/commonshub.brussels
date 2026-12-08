"use client"

import { useEffect, useRef } from "react"

/**
 * A 6-digit code, one box per digit: typing moves to the next box, backspace to the previous one,
 * and pasting (or the phone's "from Messages/Mail" suggestion) anywhere fills them all.
 */
export function CodeInput({ value, onChange, length = 6, autoFocus = false, disabled = false, label = "Code", onComplete }: { value: string; onChange: (code: string) => void; length?: number; autoFocus?: boolean; disabled?: boolean; label?: string; onComplete?: (code: string) => void }) {
  const boxes = useRef<Array<HTMLInputElement | null>>([])
  const digits = Array.from({ length }, (_, i) => value[i] ?? "")

  useEffect(() => {
    if (autoFocus) boxes.current[0]?.focus()
  }, [autoFocus])

  function set(next: string, focus: number) {
    const code = next.replace(/\D/g, "").slice(0, length)
    onChange(code)
    boxes.current[Math.min(focus, length - 1)]?.focus()
    if (code.length === length) onComplete?.(code)
  }

  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el
          }}
          aria-label={`${label}, digit ${i + 1} of ${length}`}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          // The first box takes a whole code (pasted, or suggested by the phone); the others one digit.
          maxLength={i === 0 ? length : 1}
          disabled={disabled}
          value={d}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "")
            if (typed.length > 1) return set(typed, typed.length)
            const chars = digits.slice()
            chars[i] = typed
            set(chars.join(""), typed ? i + 1 : i)
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text").replace(/\D/g, "")
            if (!pasted) return
            e.preventDefault()
            set((value.slice(0, i) + pasted).slice(0, length), i + pasted.length)
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) {
              e.preventDefault()
              const chars = digits.slice()
              chars[i - 1] = ""
              set(chars.join(""), i - 1)
            } else if (e.key === "ArrowLeft" && i > 0) boxes.current[i - 1]?.focus()
            else if (e.key === "ArrowRight" && i < length - 1) boxes.current[i + 1]?.focus()
          }}
          className="h-12 w-10 min-w-0 rounded-md border border-input bg-transparent text-center font-mono text-xl text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 sm:w-12"
        />
      ))}
    </div>
  )
}
