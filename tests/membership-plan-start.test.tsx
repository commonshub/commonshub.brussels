/**
 * @jest-environment jsdom
 *
 * The dashboard's membership card for someone who isn't a member yet: monthly
 * by card, yearly by transfer, or ten years at once, at the same three levels.
 */
import React from "react"
import { describe, expect, jest, test } from "@jest/globals"
import { fireEvent, render, screen } from "@testing-library/react"

jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }))
jest.mock("@/components/dashboard/add-email", () => ({ AddEmailCard: () => null }))

import { MembershipPlanCard } from "@/components/dashboard/membership-plan"

const payLink = () => screen.getByRole("link", { name: /^Pay / })

describe("starting a membership from the dashboard", () => {
  test("offers ten years at once, on the level picked", () => {
    render(<MembershipPlanCard plan={null} />)
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Monthly, by card", "Yearly, by transfer", "10 years, once"])

    fireEvent.click(screen.getByRole("tab", { name: "10 years, once" }))
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["€1,000Solidarity", "€1,500Regular", "€2,000Support"])
    expect(payLink().textContent).toBe("Pay €1,500 for ten years")
    expect(payLink().getAttribute("href")).toBe("/membership/ten-years?amount=1500")

    fireEvent.click(screen.getByRole("radio", { name: /€2,000/ }))
    expect(payLink().getAttribute("href")).toBe("/membership/ten-years?amount=2000")

    // The level stays when switching back.
    fireEvent.click(screen.getByRole("tab", { name: "Yearly, by transfer" }))
    expect(payLink().textContent).toBe("Pay €200 for a year by transfer")
    expect(payLink().getAttribute("href")).toBe("/membership/pay/200")
  })
})
