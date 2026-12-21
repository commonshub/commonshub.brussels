/** What a room booking can come with (charged separately), shared by the forms, the API and the emails. */
export const ROOM_OPTIONS = ["Projector", "Whiteboard", "Facilitation kit", "Coffee & tea", "Snacks", "Catering"] as const

/** Options a steward prepares or is there for: the calendar says "Steward needed" (Xavier, 2026-12-21). */
export const STEWARD_OPTIONS: readonly string[] = ["Coffee & tea", "Catering"]
export const needsSteward = (options: string[]) => options.some((x) => STEWARD_OPTIONS.includes(x))

/** Shown when Catering is picked, and in the confirmation. */
export const CATERING_NOTE = "We will contact you to confirm the catering options available."
