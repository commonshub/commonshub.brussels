/**
 * @jest-environment jsdom
 *
 * The T-shirt order page keeps the order in the browser, so coming back from
 * Stripe (or any page) finds it as it was, and a tap on a shirt's photos
 * picks its colour for the row being edited.
 */
import React from "react"
import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals"
import { act, fireEvent, render, screen } from "@testing-library/react"

jest.mock("next/image", () => ({
  __esModule: true,
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: (props: Record<string, unknown>) => <img {...(props as object)} />,
}))

import { ForgetTshirtOrder, TshirtOrder } from "@/components/tshirt/tshirt-order"
import { restoreRows, TSHIRT, TSHIRT_ORDER_KEY } from "@/lib/tshirt"

const LOOKS = [
  { colour: "Black", print: "orange & cream print", slug: "black" },
  { colour: "Cream", print: "orange & green print", slug: "cream" },
]
const renderForm = () => render(<TshirtOrder unitPrice={35} colours={TSHIRT.colours} sizes={TSHIRT.sizes} maxPerLine={10} looks={LOOKS} />)
const saved = () => JSON.parse(localStorage.getItem(TSHIRT_ORDER_KEY) ?? "null")
const colourOf = (n: number) => (screen.getByLabelText(`Colour of shirt ${n}`) as HTMLSelectElement).value
const sizeOf = (n: number) => (screen.getByLabelText(`Size of shirt ${n}`) as HTMLSelectElement).value

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

describe("restoreRows", () => {
  test("keeps what we sell, drops the rest", () => {
    const raw = JSON.stringify({
      rows: [
        { colour: "Cream", size: "M", quantity: 2 },
        { colour: "Pink", size: "M", quantity: 1 },
        { colour: "Black", size: "XXL", quantity: 99 },
      ],
      active: 7,
    })
    expect(restoreRows(raw)).toEqual({
      rows: [
        { colour: "Cream", size: "M", quantity: 2 },
        { colour: "Black", size: "", quantity: 10 },
      ],
      active: 1,
    })
  })

  test("nothing usable: null", () => {
    expect(restoreRows(null)).toBeNull()
    expect(restoreRows("not json")).toBeNull()
    expect(restoreRows(JSON.stringify({ rows: [{ colour: "Pink" }] }))).toBeNull()
    expect(restoreRows(JSON.stringify({ rows: "x" }))).toBeNull()
  })
})

describe("the order form", () => {
  test("what was chosen is saved and comes back on the next visit", () => {
    const first = renderForm()
    fireEvent.change(screen.getByLabelText("Size of shirt 1"), { target: { value: "L" } })
    fireEvent.click(screen.getByRole("button", { name: /choose Cream/ }))
    expect(saved()).toEqual({ rows: [{ colour: "Cream", size: "L", quantity: 1 }], active: 0 })
    first.unmount()

    renderForm()
    expect(colourOf(1)).toBe("Cream")
    expect(sizeOf(1)).toBe("L")
    expect(screen.getByRole("button", { name: /choose Cream/ }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: /Pay/ }).textContent).toContain("35")
  })

  test("a fresh visit doesn't overwrite a saved order before reading it", () => {
    localStorage.setItem(TSHIRT_ORDER_KEY, JSON.stringify({ rows: [{ colour: "Black", size: "S", quantity: 3 }], active: 0 }))
    renderForm()
    expect(sizeOf(1)).toBe("S")
    expect(saved().rows[0]).toEqual({ colour: "Black", size: "S", quantity: 3 })
  })

  test("a photo picks the colour of the shirt being edited", () => {
    renderForm()
    fireEvent.click(screen.getByRole("button", { name: "+ Add another shirt" }))
    // The new row is the one being edited.
    fireEvent.click(screen.getByRole("button", { name: /choose Cream/ }))
    expect(colourOf(1)).toBe("Black")
    expect(colourOf(2)).toBe("Cream")
    // Back to the first row: its colour is the one selected, and a photo changes it.
    fireEvent.focus(screen.getByLabelText("Size of shirt 1"))
    expect(screen.getByRole("button", { name: /choose Black/ }).getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(screen.getByRole("button", { name: /choose Cream/ }))
    expect(colourOf(1)).toBe("Cream")
    expect(colourOf(2)).toBe("Cream")
  })

  test("removing the row being edited moves to the one before", () => {
    renderForm()
    fireEvent.click(screen.getByRole("button", { name: "+ Add another shirt" }))
    fireEvent.click(screen.getByRole("button", { name: "Remove shirt 2" }))
    fireEvent.click(screen.getByRole("button", { name: /choose Cream/ }))
    expect(colourOf(1)).toBe("Cream")
  })

  test("the thank-you page forgets the order", () => {
    localStorage.setItem(TSHIRT_ORDER_KEY, "{}")
    act(() => {
      render(<ForgetTshirtOrder />)
    })
    expect(localStorage.getItem(TSHIRT_ORDER_KEY)).toBeNull()
  })
})
