import { bookingRequestEmail } from "@/lib/booking-request-email"

describe("a guest's booking request confirmation", () => {
  it("has every detail, escaped, and the catering note when catering is picked", () => {
    const { subject, html, text } = bookingRequestEmail({
      name: "Ann <b>", email: "ann@example.org", organisation: "Acme", roomName: "Ostrom Room", when: "Tuesday 12 January 2027 at 10:00",
      duration: 2, people: 12, options: ["Coffee & tea", "Catering"], isPrivate: false, notes: "Vegan\nplease",
    })
    expect(subject).toBe("Booking request: Ostrom Room, Tuesday 12 January 2027 at 10:00")
    expect(html).toContain("Hi Ann &lt;b&gt;")
    expect(html).toContain("Coffee &amp; tea, Catering")
    expect(html).toContain("Vegan<br>please")
    expect(text).toContain("Catering: We will contact you to confirm the catering options available.")
    expect(text).toContain("Number of people: 12")
    expect(bookingRequestEmail({ name: "B", email: "b@x.org", roomName: "Mush Room", when: "x", duration: 1, people: 2, options: [], isPrivate: true }).text).not.toContain("Catering")
  })
})
