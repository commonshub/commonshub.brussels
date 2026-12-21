"use client"

import type React from "react"
import { Loader2 } from "lucide-react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { todayInBrussels } from "@/lib/hub-booking"
import { CATERING_NOTE, ROOM_OPTIONS } from "@/lib/room-options"

/**
 * The pieces of a room booking form, shared by the member booking (dashboard, /book signed in)
 * and the guest request (/book): when, which room is free, options, notes.
 */

export { ROOM_OPTIONS, STEWARD_OPTIONS, needsSteward, CATERING_NOTE } from "@/lib/room-options"
export const DURATIONS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export const hoursText = (h: number) => (h === 0.5 ? "30 min" : `${h} hour${h === 1 ? "" : "s"}`)

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"

/** Date, start, duration (and when it ends), number of people. */
export function WhenFields(p: {
  date: string
  time: string
  duration: number
  endTime: string
  people: string
  onDate: (v: string) => void
  onTime: (v: string) => void
  onDuration: (v: number) => void
  onPeople: (v: string) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <Field id="date" label="Date">
          <Input id="date" type="date" required value={p.date} min={todayInBrussels()} onChange={(e) => p.onDate(e.target.value)} />
        </Field>
      </div>
      <Field id="start" label="From">
        <Input id="start" type="time" required step={1800} value={p.time} onChange={(e) => p.onTime(e.target.value)} />
      </Field>
      <Field id="duration" label="Duration">
        <select id="duration" value={p.duration} onChange={(e) => p.onDuration(Number(e.target.value))} className={selectClass}>
          {DURATIONS.map((h) => (
            <option key={h} value={h}>
              {hoursText(h)}
            </option>
          ))}
        </select>
      </Field>
      <p className="col-span-2 -mt-1 text-xs text-muted-foreground">Until {p.endTime}</p>
      <div className="col-span-2">
        <Field id="people" label="Number of people">
          <Input id="people" type="number" inputMode="numeric" min={1} max={500} required value={p.people} onChange={(e) => p.onPeople(e.target.value)} />
        </Field>
      </div>
    </div>
  )
}

export type RoomAvail = { available: boolean; reason?: string }

/**
 * The rooms to pick from, each free or not for the chosen time, with its price.
 * avail: null while checking; {} when the times can't be booked (not on a half hour).
 */
export function RoomChoice(p: {
  rooms: Array<{ slug: string; name: string; capacity?: number; note?: string }>
  avail: Record<string, RoomAvail> | null
  room: string
  people: string
  onPick: (slug: string) => void
  cost: (slug: string) => React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label>Room</Label>
      {p.avail === null ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking which rooms are free…
        </p>
      ) : !Object.keys(p.avail).length ? (
        <p className="text-sm text-muted-foreground">Rooms are booked by half hours: start on :00 or :30.</p>
      ) : (
        <div className="grid gap-2" role="radiogroup" aria-label="Room">
          {p.rooms.map((r) => {
            const a = p.avail?.[r.slug]
            const on = p.room === r.slug
            const tooSmall = !!r.capacity && Number(p.people) > r.capacity
            const cost = a?.available ? p.cost(r.slug) : null
            return (
              <button key={r.slug} type="button" role="radio" aria-checked={on} disabled={!a?.available} onClick={() => p.onPick(r.slug)} className={`flex items-center justify-between gap-3 rounded-xl border-2 p-3 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-primary bg-primary/10" : "border-border hover:border-primary/60"}`}>
                <span className="min-w-0">
                  <span className="block font-semibold text-foreground">{r.name}</span>
                  <span className={`block text-xs ${tooSmall && a?.available ? "text-destructive" : "text-muted-foreground"}`}>{a && !a.available ? a.reason || "Not free then" : r.capacity ? `Up to ${r.capacity} ${r.capacity === 1 ? "person" : "people"}` : r.note || ""}</span>
                </span>
                {cost && <span className="shrink-0 text-right font-medium text-foreground">{cost}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The options (charged separately) and whether the event is private. */
export function RoomExtras({ extras, onExtras, isPrivate, onPrivate }: { extras: string[]; onExtras: (l: string[]) => void; isPrivate: boolean; onPrivate: (v: boolean) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Options</legend>
      <div className="grid grid-cols-2 gap-2">
        {ROOM_OPTIONS.map((x) => (
          <label key={x} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={extras.includes(x)} onChange={(e) => onExtras(e.target.checked ? [...extras, x] : extras.filter((y) => y !== x))} className="h-4 w-4 accent-[var(--primary)]" />
            {x}
          </label>
        ))}
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isPrivate} onChange={(e) => onPrivate(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
          Private event (not on the public calendar)
        </label>
      </div>
      {extras.includes("Catering") && <p className="rounded-md bg-primary/10 px-3 py-2 text-sm text-foreground">{CATERING_NOTE}</p>}
      <p className="text-xs text-muted-foreground">The options you select are charged separately, based on the number of people.</p>
    </fieldset>
  )
}

export function NotesField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field id="notes" label="Additional notes">
      <textarea id="notes" value={value} maxLength={800} rows={3} onChange={(e) => onChange(e.target.value)} placeholder="Anything we should know or prepare" className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm" />
    </Field>
  )
}

/** Whether [start, end) overlaps any of these busy spans (ISO strings or dates). */
export function overlaps(start: string, end: string, busy: Array<{ start: string; end: string }>): boolean {
  const s = new Date(start).getTime()
  const e = new Date(end).getTime()
  return busy.some((b) => new Date(b.start).getTime() < e && new Date(b.end).getTime() > s)
}
