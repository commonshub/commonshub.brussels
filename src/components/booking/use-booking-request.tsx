"use client"

import { useState } from "react"
import { signIn } from "next-auth/react"
import { Loader2, Mail } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MemberBookingDialog, type RoomPrefill } from "@/components/dashboard/hub-booking"

/** What a booking form sends to /api/booking-request. */
export type BookingPayload = Record<string, unknown> & { email: string; room: string; dateTime: string; duration?: string | number; name?: string }

type Stage = "form" | "code" | "sent"

const hm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

/** The member booking's starting point from the form: room, day, start, and the end from the duration. */
export function prefillFrom(p: BookingPayload): RoomPrefill {
  const [date, time = ""] = p.dateTime.split("T")
  const [h, m] = time.split(":").map(Number)
  const hours = Number(p.duration) || 1
  const end = Number.isFinite(h) ? Math.min(h * 60 + (m || 0) + Math.round(hours * 60), 23 * 60 + 30) : NaN
  return { room: p.room, date, time: time.slice(0, 5), endTime: Number.isFinite(end) ? hm(end) : undefined, title: p.organisation ? String(p.organisation) : undefined }
}

/**
 * Sending a room-booking request: the address is proved with a 6-digit code
 * first. A member (signed in, or whose code turns out to be their sign-in
 * code) books the room themselves instead, in the member booking, filled in
 * with what they typed.
 */
export function useBookingRequest() {
  const [stage, setStage] = useState<Stage>("form")
  const [payload, setPayload] = useState<BookingPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [memberOpen, setMemberOpen] = useState(false)

  async function post(p: BookingPayload, code?: string) {
    const res = await fetch("/api/booking-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(code ? { ...p, code } : p),
    })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as { success?: boolean; codeSent?: boolean; memberFlow?: boolean; trySignIn?: boolean; error?: string } }
  }

  /** The form's submit: true once the request is sent (or the member booking opened). */
  async function submit(p: BookingPayload): Promise<void> {
    setBusy(true)
    setError(null)
    setPayload(p)
    try {
      const { ok, data } = await post(p)
      if (data.memberFlow) return setMemberOpen(true)
      if (data.codeSent) return setStage("code")
      if (ok && data.success) return setStage("sent")
      setError(data.error ?? "Something went wrong, please try again.")
    } catch {
      setError("Something went wrong, please try again.")
    } finally {
      setBusy(false)
    }
  }

  async function confirm(code: string): Promise<void> {
    if (!payload) return
    setBusy(true)
    setError(null)
    try {
      const { ok, data } = await post(payload, code)
      if (ok && data.success) return setStage("sent")
      if (data.trySignIn) {
        // A member's address got their sign-in code: it opens a session, then they book it themselves.
        const r = await signIn("email-code", { email: payload.email.trim().toLowerCase(), code: code.replace(/\s/g, ""), redirect: false })
        if (r?.ok && !r.error) {
          setStage("form")
          return setMemberOpen(true)
        }
      }
      setError(data.error ?? "That code didn't match, or it has expired.")
    } catch {
      setError("Something went wrong, please try again.")
    } finally {
      setBusy(false)
    }
  }

  async function resend() {
    if (payload) await submit(payload)
  }

  return { stage, setStage, payload, error, busy, submit, confirm, resend, memberOpen, setMemberOpen }
}

export type BookingRequest = ReturnType<typeof useBookingRequest>

/** Asks for the code mailed to the address. */
export function BookingCodeStep({ req }: { req: BookingRequest }) {
  const [code, setCode] = useState("")
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void req.confirm(code)
      }}
    >
      <div className="flex items-start gap-3">
        <Mail className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="text-sm">
          We emailed a 6-digit code to <strong className="break-all">{req.payload?.email}</strong>. Type it here to send your request.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="booking-code">Code</Label>
        <Input
          id="booking-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
          className="font-mono text-lg tracking-[0.3em]"
          autoFocus
          required
        />
      </div>
      {req.error && <p className="text-sm text-destructive">{req.error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={req.busy || code.replace(/\s/g, "").length !== 6}>
          {req.busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Confirm
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => void req.resend()} disabled={req.busy}>
          Send a new code
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => req.setStage("form")} disabled={req.busy}>
          Change my details
        </Button>
      </div>
    </form>
  )
}

/** The member booking dialog, opened when the request turns out to be from a member. */
export function MemberBookingFromRequest({ req }: { req: BookingRequest }) {
  return <MemberBookingDialog open={req.memberOpen} onOpenChange={req.setMemberOpen} prefill={req.payload ? prefillFrom(req.payload) : undefined} />
}
