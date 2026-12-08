import { describe, expect, test } from "@jest/globals"

import { payLinkPath } from "@/components/pay-link-builder"
import { parsePayRequest } from "@/lib/pay-link"

const back = (path: string) => parsePayRequest(Object.fromEntries(new URLSearchParams(path.split("?")[1] ?? "")))

describe("/pay link builder", () => {
  test("the link carries what was typed, and /pay reads it back", () => {
    const path = payLinkPath("12,5", "Fridge restock")
    expect(path).toBe("/pay?amount=12.50&description=Fridge+restock")
    expect(back(path)).toEqual({ amount: 12.5, structured: null, message: "Fridge restock" })
  })
  test("round amounts stay short; nothing typed, no parameters", () => {
    expect(payLinkPath("50", "")).toBe("/pay?amount=50")
    expect(payLinkPath("", "  ")).toBe("/pay")
    expect(payLinkPath("abc", "x")).toBe("/pay?description=x")
  })
  test("a structured communication survives the link", () => {
    expect(back(payLinkPath("100", "+++090/9337/55493+++")).structured).toBe("+++090/9337/55493+++")
  })
})
