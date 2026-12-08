"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, Calendar } from "lucide-react"

import { BookingForm } from "@/components/booking-form"
import { RoomBookingPage } from "@/components/dashboard/hub-booking"
import { SignInInline } from "@/components/sign-in-dialog"
import { Button } from "@/components/ui/button"

/**
 * /book. Signed in (a member, or one of our customers with their email): the dashboard's room
 * booking, for themselves, one of their organisations or someone else, paid in euros or tokens.
 * Otherwise: as a guest (the request form, a code to confirm the email), or sign in as a member.
 */
export function BookPage({ signedIn, nonMember, room, date }: { signedIn: boolean; nonMember: boolean; room?: string; date?: string }) {
  const [as, setAs] = useState<"guest" | "member">("guest")
  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1 py-12">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <Link href="/calendar">
              <Button variant="ghost" size="sm" className="mb-4 cursor-pointer gap-2">
                <ArrowLeft className="h-4 w-4" />
                Back to Calendar
              </Button>
            </Link>
            <div className="flex items-center gap-3">
              <Calendar className="h-8 w-8 text-primary" />
              <h1 className="text-3xl font-bold">Book a room</h1>
            </div>
            {signedIn && <p className="mt-2 text-muted-foreground">For you, one of your organisations or someone else.</p>}
          </div>

          {signedIn ? (
            <RoomBookingPage prefill={{ room, date }} />
          ) : (
            <>
              <div className="mb-6 grid grid-cols-2 rounded-full border border-border p-1 text-sm" role="tablist" aria-label="Book">
                {(["guest", "member"] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={as === t} onClick={() => setAs(t)} className={`min-h-10 rounded-full font-medium transition ${as === t ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`}>
                    {t === "guest" ? "As a guest" : "As a member"}
                  </button>
                ))}
              </div>
              {as === "guest" ? (
                <>
                  <p className="mb-6 text-muted-foreground">Fill out the form below and we&apos;ll get back to you to confirm your booking.</p>
                  <BookingForm preselectedRoomId={room} preselectedDate={date} />
                </>
              ) : (
                <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
                  {nonMember ? (
                    <p className="text-sm text-muted-foreground">
                      You&apos;re signed in with Discord, but not as a member yet.{" "}
                      <Link href="/membership" className="text-primary underline">
                        Become a member
                      </Link>{" "}
                      or book as a guest.
                    </p>
                  ) : (
                    <>
                      <SignInInline />
                      <p className="mt-4 text-xs text-muted-foreground">Members and our customers book online right away, at their price.</p>
                      <div className="mt-6 border-t border-border pt-5">
                        <h2 className="text-lg font-semibold">Not a member yet?</h2>
                        <p className="mt-1 text-sm text-muted-foreground">Make the Commons Hub your home! Apply to become a member, steward this common space with us and get a 30% discount on your bookings.</p>
                        <Button asChild variant="outline" className="mt-3">
                          <Link href="/apply">Apply</Link>
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
