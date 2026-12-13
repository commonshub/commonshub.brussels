/**
 * The Commons Hub T-shirt: what is on sale and at what price. The checkout
 * (app/api/tshirt/checkout) prices an order from here only, never from what
 * the browser sends. Started as @the_sweetbear's member page
 * (/members/the_sweetbear/tshirt-order.html).
 */

export const TSHIRT = {
  name: "Commons Hub T-shirt",
  /** Per shirt, in euros, 21% Belgian VAT included. */
  unitPrice: 35,
  vatRate: 0.21,
  colours: ["Black", "Cream"],
  sizes: ["S", "M", "L", "XL"],
  /** Of one colour and size, in one order. */
  maxPerLine: 10,
  /** The first batch closes at the end of this day (Brussels); later orders roll into the next batch. */
  batchCloses: "2026-12-16",
  pickup: "Commons Hub, Rue de la Madeleine 51, 1000 Brussels",
  channel: "#stickers-and-tshirts",
} as const

export type Colour = (typeof TSHIRT.colours)[number]
export type Size = (typeof TSHIRT.sizes)[number]

export interface OrderLine {
  colour: Colour
  size: Size
  quantity: number
}

const isColour = (c: unknown): c is Colour => TSHIRT.colours.includes(c as Colour)
const isSize = (s: unknown): s is Size => TSHIRT.sizes.includes(s as Size)

/**
 * What the browser asked for, as order lines: known colours and sizes only,
 * the same colour and size merged, at most `maxPerLine` of each. Throws with
 * a message for the buyer when a line is not one we sell.
 */
export function parseOrder(items: unknown): OrderLine[] {
  if (!Array.isArray(items) || items.length === 0) throw new Error("Nothing selected")
  if (items.length > TSHIRT.colours.length * TSHIRT.sizes.length * 2) throw new Error("Too many lines")
  const merged = new Map<string, OrderLine>()
  for (const item of items as Array<{ colour?: unknown; size?: unknown; quantity?: unknown }>) {
    if (!isColour(item?.colour)) throw new Error("Unknown colour")
    if (!isSize(item?.size)) throw new Error("Choose a size for every shirt")
    const quantity = Number(item.quantity)
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("How many shirts?")
    const key = `${item.colour}/${item.size}`
    const line = merged.get(key) ?? { colour: item.colour, size: item.size, quantity: 0 }
    line.quantity += quantity
    if (line.quantity > TSHIRT.maxPerLine) throw new Error(`At most ${TSHIRT.maxPerLine} of one colour and size`)
    merged.set(key, line)
  }
  // In the catalogue's order, so the same order always reads the same.
  const rank = (l: OrderLine) => TSHIRT.colours.indexOf(l.colour) * 10 + TSHIRT.sizes.indexOf(l.size)
  return [...merged.values()].sort((a, b) => rank(a) - rank(b))
}

export const shirtCount = (lines: OrderLine[]) => lines.reduce((n, l) => n + l.quantity, 0)

/** "2× Black M, 1× Cream S": for the metadata, the thank-you page and the Hub's email. */
export const orderSummary = (lines: OrderLine[]) => lines.map((l) => `${l.quantity}× ${l.colour} ${l.size}`).join(", ")

/** After the batch's last day, in Brussels. */
export function batchClosed(now = new Date()): boolean {
  const today = now.toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" })
  return today > TSHIRT.batchCloses
}
