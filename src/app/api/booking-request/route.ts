import { Resend } from "resend";
import { NextResponse } from "next/server";
import { createDiscordThread } from "@/lib/discord";
import settings from "@/settings/settings.json";
import roomsData from "@/settings/rooms.json";
import { bookableFromHour, bookableFromLabel } from "@/lib/room-hours";
import { formatAddress, fromSite, fromSubmitter } from "@/lib/email-address";
import { auth } from "@/auth";
import { isMember } from "@/lib/admin-check";
import { checkBookingCode, sendBookingCode } from "@/lib/booking-code";
import { isEmail } from "@/lib/membership-application";
import { normalizeEmail } from "@/lib/partner-email";
import { bookingRequestEmail, HUB_EMAIL } from "@/lib/booking-request-email";
import { CATERING_NOTE, needsSteward } from "@/lib/room-options";

const roomNames: Record<string, string> = {
  mush: "Mush Room",
  angel: "Angel Room",
  satoshi: "Satoshi Room",
  ostrom: "Ostrom Room",
  playroom: "Playroom",
};

export async function POST(request: Request) {
  try {
    // Initialize Resend client at runtime, not at build time
    const resend = new Resend(process.env.RESEND_API_KEY);

    const data = await request.json();

    const {
      name,
      email,
      organisation,
      numberOfPeople,
      dateTime,
      duration,
      room,
      projector,
      whiteboard,
      facilitationKit,
      coffeeTea,
      snacks,
      catering,
      isPrivate,
      additionalNotes,
    } = data;

    // dateTime is the hub's wall-clock time ("2026-10-08T19:00"), as typed in the form.
    const bookableFrom = roomsData.rooms.find((r) => r.id === room)?.bookableFrom;
    const startHour = parseInt(String(dateTime ?? "").split("T")[1] ?? "", 10);
    if (bookableFrom && !(startHour >= bookableFromHour(bookableFrom))) {
      return NextResponse.json({ error: `This room can only be booked ${bookableFromLabel(bookableFrom)}.` }, { status: 400 });
    }

    // Someone who can book the room themselves (a member, or signed in with an email code) does
    // it on the spot, as on their dashboard: no request for the team.
    const session = await auth();
    if (session?.user && (session.user.authMethod === "email" || (await isMember()))) {
      return NextResponse.json({ memberFlow: true });
    }
    // Everyone else proves the address with a 6-digit code first (lib/booking-code.ts); an address
    // their Discord account already proved needs none.
    if (!isEmail(normalizeEmail(String(email ?? "")))) {
      return NextResponse.json({ error: "That email address doesn't look valid." }, { status: 400 });
    }
    const proved = !!session?.user?.email && normalizeEmail(session.user.email) === normalizeEmail(email);
    if (!proved) {
      if (typeof data.code !== "string" || !data.code.trim()) {
        const r = await sendBookingCode(email);
        return r.ok ? NextResponse.json({ codeSent: true }) : NextResponse.json({ error: r.error }, { status: r.status });
      }
      const check = checkBookingCode(email, data.code);
      if (check === "too-many") return NextResponse.json({ error: "Too many tries: ask for a new code in a few minutes." }, { status: 429 });
      // Not the site's code: it may be a member's sign-in code, which the browser tries next.
      if (check === "wrong") return NextResponse.json({ error: "That code didn't match, or it has expired.", trySignIn: true }, { status: 400 });
    }

    const roomName = roomNames[room] || room;
    const formattedDate = new Date(dateTime).toLocaleString("en-BE", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const options = [
      projector && "Projector",
      whiteboard && "Whiteboard",
      facilitationKit && "Facilitation kit",
      coffeeTea && "Coffee & tea",
      snacks && "Snacks",
      catering && "Catering",
    ].filter((o): o is string => typeof o === "string");

    // One email: the confirmation to them, hello@ in cc, so the team answers in the same thread.
    const mail = bookingRequestEmail({
      name: String(name ?? ""),
      email: String(email ?? ""),
      organisation: organisation ? String(organisation) : undefined,
      roomName,
      when: formattedDate,
      duration: Number(duration),
      people: numberOfPeople,
      options,
      isPrivate: !!isPrivate,
      notes: additionalNotes ? String(additionalNotes).slice(0, 2000) : undefined,
    });
    await resend.emails.send({
      from: fromSite(),
      to: [formatAddress(name, email)],
      cc: [HUB_EMAIL],
      replyTo: HUB_EMAIL,
      subject: `${isPrivate ? "[PRIVATE] " : ""}${mail.subject}`,
      html: mail.html,
      text: mail.text,
    });

    // Format date concisely for thread title (e.g., "Feb 15")
    const shortDate = new Date(dateTime).toLocaleDateString("en-BE", {
      month: "short",
      day: "numeric",
    });

    // Concise thread title - just room, date, and name
    const threadTitle = `${roomName} · ${shortDate} · ${name}`;

    // Detailed first message with all booking info
    const discordContent = `📅 **New Booking Request**
${isPrivate ? "🔒 **PRIVATE** - to be handled by paid staff" : "🌐 Public request - can be picked up by community members"}

**Contact:** ${name} (${email})${organisation ? `\n**Organisation:** ${organisation}` : ""}
**Room:** ${roomName}
**People:** ${numberOfPeople}
**Date:** ${formattedDate}
**Duration:** ${duration} hour(s)
${options.length > 0 ? `**Options:** ${options.join(", ")}` : ""}${needsSteward(options) ? `\n🙋 **Steward needed** (${options.join(", ")})` : ""}${options.includes("Catering") ? `\n🍽️ Catering: ${CATERING_NOTE.replace("We will", "we need to")}` : ""}
${additionalNotes ? `**Notes:** ${additionalNotes}` : ""}`;

    await createDiscordThread(
      settings.discord.channels.requests,
      threadTitle,
      discordContent,
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error sending booking request:", error);
    return NextResponse.json(
      { error: "Failed to send booking request" },
      { status: 500 },
    );
  }
}
