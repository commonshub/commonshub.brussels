/**
 * Runs once when the server starts. Vouches given on Discord (a ✅ reaction on
 * an application's post in #membership) are synced every two minutes, so an
 * application is approved without anyone opening /members/pending. Accepted applicants who
 * haven't paid a week later get one reminder; applicants still short of vouches two weeks after
 * applying get one invitation to come and meet us. A bank transfer whose message carries an
 * application's id onboards the applicant, as a card payment does. The hub's recurring todos
 * (lib/hub-recurring.ts) are added on their days.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return
  // The hub's recurring todos (taking the trash out on Sundays and Wednesdays): added once on their day.
  const { addRecurringTodos } = await import("./lib/hub-recurring")
  const recurring = () =>
    addRecurringTodos()
      .then((added) => added.length && console.log("[hub] added recurring todos:", added.join(" · ")))
      .catch((error) => console.error("[hub] recurring todos failed:", error))
  setTimeout(recurring, 60_000)
  setInterval(recurring, 15 * 60_000)
  // Bank transfers with "Membership <application id>" in their message: onboard the applicant (checked hourly).
  const onboardTransfers = () =>
    import("./lib/membership-applications-store")
      .then(({ onboardTransfers }) => onboardTransfers())
      .then((done) => done.length && console.log("[membership] onboarded after a bank transfer:", done.join(", ")))
      .catch((error) => console.error("[membership] matching bank transfers failed:", error))
  setTimeout(onboardTransfers, 90_000)
  setInterval(onboardTransfers, 60 * 60_000)
  if (!process.env.DISCORD_BOT_TOKEN) return
  const { remindUnpaid, remindVouches, syncReactionVouches } = await import("./lib/membership-applications-store")
  // Todos done at the hub, told in #contributions: also those a device sent late (it was offline).
  const { syncContributions } = await import("./lib/hub-contributions")
  setInterval(() => void syncContributions(), 5 * 60_000)
  let running = false
  setInterval(() => {
    if (running) return
    running = true
    syncReactionVouches()
      .catch((error) => console.error("[membership] reaction sync failed:", error))
      .finally(() => (running = false))
    // Hourly is enough: opening /members/pending also syncs, so a member who looks sees the latest.
  }, 60 * 60_000)
  // Accepted a week ago and not paid: one personal reminder (checked hourly, sent in the daytime).
  if (PAYMENT_REMINDERS)
    setInterval(() => {
      remindUnpaid().catch((error) => console.error("[membership] payment reminders failed:", error))
    }, 60 * 60_000)
  // Applied two weeks ago, still short of vouches: one invitation to come and meet us.
  if (VOUCH_REMINDERS)
    setInterval(() => {
      remindVouches().catch((error) => console.error("[membership] vouch reminders failed:", error))
    }, 60 * 60_000)
}

/** On since 4 December 2026: Xavier checked who'd get it and approved the email. */
const PAYMENT_REMINDERS = true
/** Off until the list of who'd get it has been checked. */
const VOUCH_REMINDERS = false
