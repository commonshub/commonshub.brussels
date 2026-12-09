/** @jest-environment jsdom */
import { render, screen } from "@testing-library/react"

import { PassView } from "@/components/pass/pass-view"

const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
const open = (startTime: number) => {
  window.location.hash = `name=Tree&host=Xavier&reason=guest&timestamp=1&startTime=${startTime}&duration=240&pass=half-day&sig=abc`
}

afterEach(() => jest.useRealTimers())

test("before the pass: the door button is there, disabled, saying when it will work", () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-09T08:00:00Z"))
  open(at("2026-12-09T14:30:00Z"))
  render(<PassView />)
  const button = screen.getByRole("button", { name: /open the door/i })
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/today at 15:00/)).toBeTruthy()
  expect(screen.queryByRole("link", { name: /open the door/i })).toBeNull()
})

test("during the pass: a live link", () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-09T15:00:00Z"))
  open(at("2026-12-09T14:30:00Z"))
  render(<PassView />)
  expect(screen.getByRole("link", { name: /open the door/i }).getAttribute("href")).toContain("door.commonshub.brussels/open")
})

test("after: disabled, expired", () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-12-10T08:00:00Z"))
  open(at("2026-12-09T14:30:00Z"))
  render(<PassView />)
  expect((screen.getByRole("button", { name: /open the door/i }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/expired at/)).toBeTruthy()
})
