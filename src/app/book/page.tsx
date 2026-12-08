import { auth } from "@/auth"
import { BookPage } from "@/components/booking/book-page"
import { isMember } from "@/lib/admin-check"
import { botIdentity } from "@/lib/token-bot"

/** Book a room: signed in, the members' booking (also for customers signed in with their email); otherwise as a guest or sign in. */
export default async function BookingPage({ searchParams }: { searchParams: Promise<{ room?: string; date?: string }> }) {
  const { room, date } = await searchParams
  const session = await auth()
  const who = botIdentity(session?.user)
  // A Discord account books through the bot only when it's a member's; an email or test sign-in always (in euros).
  const signedIn = !!who && (typeof who !== "string" || (await isMember()))
  return <BookPage signedIn={signedIn} nonMember={!!who && !signedIn} room={room || undefined} date={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined} />
}
