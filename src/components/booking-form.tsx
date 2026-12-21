"use client";

import type React from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle, Loader2 } from "lucide-react";

import { BookingCodeStep, MemberBookingFromRequest, useBookingRequest } from "@/components/booking/use-booking-request";
import { Field, NotesField, overlaps, RoomChoice, RoomExtras, WhenFields, type RoomAvail } from "@/components/booking/room-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TokenTerms } from "@/components/token-terms";
import { brusselsIso, nextHalfHour, plusHours, todayInBrussels } from "@/lib/hub-booking";
import roomsData from "@/settings/rooms.json";

interface BookingFormProps {
  preselectedRoomId?: string;
  preselectedDate?: string;
}

// Rooms with a price can be booked.
const bookableRooms = roomsData.rooms.filter((room) => room.pricePerHour > 0 || room.tokensPerHour > 0);

const EXTRA_KEYS: Record<string, string> = { Projector: "projector", Whiteboard: "whiteboard", "Facilitation kit": "facilitationKit", "Coffee & tea": "coffeeTea", Snacks: "snacks", Catering: "catering" };

const fmtEur = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" }).format(n);

/** Why a guest can't book this room at that time, from what we know publicly; null when it looks free. */
function guestReason(room: (typeof bookableRooms)[number], time: string): string | null {
  if ("membershipRequired" in room && room.membershipRequired) return "For members only.";
  if ("bookableFrom" in room && room.bookableFrom && time < room.bookableFrom) return `Can only be booked from ${room.bookableFrom}.`;
  return null;
}

/**
 * /book as a guest: when, which room is free, who you are, the rest. The request is confirmed with
 * a code sent to the email address; a steward gets back to them. The same pieces as the member booking.
 */
export function BookingForm({ preselectedRoomId, preselectedDate }: BookingFormProps) {
  const req = useBookingRequest();
  const [date, setDate] = useState(preselectedDate || todayInBrussels());
  const [time, setTime] = useState(preselectedDate ? "10:00" : nextHalfHour());
  const [duration, setDuration] = useState(2);
  const [people, setPeople] = useState("");
  const [room, setRoom] = useState(preselectedRoomId || "");
  const [avail, setAvail] = useState<Record<string, RoomAvail> | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [notes, setNotes] = useState("");
  const endTime = plusHours(time, duration);
  const codeStep = req.stage === "code";
  const codeBox = useRef<HTMLDivElement>(null);
  // The code step appears below the request: bring it into view.
  useEffect(() => {
    if (codeStep) codeBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [codeStep]);
  const selectedRoom = bookableRooms.find((r) => r.id === room);

  // Which rooms are free then: the public room calendars for that day.
  useEffect(() => {
    if (!endTime || endTime <= time || !/:(00|30)$/.test(time) || !/:(00|30)$/.test(endTime)) return setAvail({});
    let stale = false;
    setAvail(null);
    const t = setTimeout(() => {
      const start = brusselsIso(date, time);
      const end = brusselsIso(date, endTime);
      fetch(`/api/room-events?start=${encodeURIComponent(brusselsIso(date, "00:00"))}&end=${encodeURIComponent(brusselsIso(date, "23:59"))}`)
        .then((r) => r.json())
        .then((d: { events?: Array<{ roomId: string; start: string; end: string }> }) => {
          if (stale) return;
          const events = d.events ?? [];
          setAvail(
            Object.fromEntries(
              bookableRooms.map((r) => {
                const why = guestReason(r, time) ?? (overlaps(start, end, events.filter((e) => e.roomId === r.id)) ? `${r.name} is not free then.` : null);
                return [r.id, { available: !why, reason: why ?? undefined }];
              }),
            ),
          );
        })
        // The calendars didn't answer: let them pick, a steward confirms anyway.
        .catch(() => !stale && setAvail(Object.fromEntries(bookableRooms.map((r) => [r.id, { available: !guestReason(r, time), reason: guestReason(r, time) ?? undefined }]))));
    }, 350);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [date, time, endTime]);

  // The chosen room got taken by a change of time: choose again.
  useEffect(() => {
    if (avail && room && avail[room] && !avail[room].available) setRoom("");
  }, [avail, room]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room) return;
    await req.submit({
      name,
      email,
      organisation,
      numberOfPeople: people,
      dateTime: `${date}T${time}`,
      duration,
      ...Object.fromEntries(Object.entries(EXTRA_KEYS).map(([label, key]) => [key, extras.includes(label)])),
      isPrivate,
      additionalNotes: notes,
      room,
    });
  };

  if (req.stage === "sent") {
    return (
      <Card className="border-green-200 bg-green-50">
        <CardContent className="pt-6">
          <div className="space-y-4 text-center">
            <CheckCircle className="mx-auto h-12 w-12 text-green-600" />
            <h3 className="text-xl font-semibold text-green-800">Booking request sent</h3>
            <p className="text-green-700">
              Thank you for your booking request{selectedRoom && ` for the ${selectedRoom.name}`}. We&apos;ll get back to you shortly to confirm it.
            </p>
            <p className="text-green-700">Make the Commons Hub your home: become a member, steward this common space with us and get a 30% discount on your next booking.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild>
                <Link href="/apply">Apply</Link>
              </Button>
              <Button variant="outline" onClick={() => req.setStage("form")}>
                Make another booking
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <MemberBookingFromRequest req={req} />
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Waiting for the code: the request stays in view, locked until they change their details. */}
          <fieldset disabled={codeStep} className="min-w-0 space-y-5 disabled:opacity-70">
          <WhenFields date={date} time={time} duration={duration} endTime={endTime} people={people} onDate={setDate} onTime={setTime} onDuration={setDuration} onPeople={setPeople} />

          <RoomChoice
            rooms={bookableRooms.map((r) => ({ slug: r.id, name: r.name, capacity: r.capacity }))}
            avail={avail}
            room={room}
            people={people}
            onPick={setRoom}
            cost={(id) => {
              const r = bookableRooms.find((x) => x.id === id);
              return r ? (
                <span className="block">
                  {fmtEur(r.pricePerHour * duration)} <span className="text-xs font-normal text-muted-foreground">+ VAT</span>
                  <span className="block text-xs font-normal text-muted-foreground">{fmtEur(r.pricePerHour)}/h</span>
                </span>
              ) : null;
            }}
          />
          {selectedRoom && <TokenTerms kinds={["rooms"]} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="name" label="Your name">
              <Input id="name" required value={name} maxLength={100} autoComplete="name" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field id="email" label="Your email">
              <Input id="email" type="email" required value={email} maxLength={200} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
            </Field>
          </div>
          <Field id="organisation" label="Organisation or community (optional)">
            <Input id="organisation" value={organisation} maxLength={120} autoComplete="organization" onChange={(e) => setOrganisation(e.target.value)} />
          </Field>

          <RoomExtras extras={extras} onExtras={setExtras} isPrivate={isPrivate} onPrivate={setIsPrivate} />
          <NotesField value={notes} onChange={setNotes} />
          </fieldset>

          {!codeStep && (
          <Button type="submit" className="w-full cursor-pointer" disabled={req.busy || !room}>
            {req.busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending…
              </>
            ) : (
              "Send booking request"
            )}
          </Button>
          )}
          {!codeStep && !room && avail && Object.keys(avail).length > 0 && <p className="text-center text-xs text-muted-foreground">Pick a room above.</p>}
          {!codeStep && req.error && <p className="text-sm text-destructive">{req.error}</p>}
        </form>
        {codeStep && (
          <div ref={codeBox} className="mt-6 rounded-xl border border-primary bg-primary/5 p-4">
            <h3 className="mb-3 font-semibold text-foreground">Check your email</h3>
            <BookingCodeStep req={req} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
