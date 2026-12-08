/**
 * @jest-environment jsdom
 */
import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"

import { CodeInput } from "@/components/ui/code-input"

function Harness({ onComplete }: { onComplete: (c: string) => void }) {
  const [code, setCode] = useState("")
  return (
    <>
      <CodeInput value={code} onChange={setCode} onComplete={onComplete} autoFocus />
      <output data-testid="code">{code}</output>
    </>
  )
}
const box = (n: number) => screen.getByLabelText(`Code, digit ${n} of 6`) as HTMLInputElement

test("one box per digit: typing moves on, and the full code completes", () => {
  const done = jest.fn()
  render(<Harness onComplete={done} />)
  expect(document.activeElement).toBe(box(1))
  for (const [i, d] of ["4", "8", "1", "5", "9", "2"].entries()) fireEvent.change(box(i + 1), { target: { value: d } })
  expect(screen.getByTestId("code").textContent).toBe("481592")
  expect(done).toHaveBeenCalledWith("481592")
})

test("pasting in the first box fills them all (spaces and dashes ignored)", () => {
  const done = jest.fn()
  render(<Harness onComplete={done} />)
  fireEvent.paste(box(1), { clipboardData: { getData: () => "481 592" } })
  expect([1, 2, 3, 4, 5, 6].map((n) => box(n).value).join("")).toBe("481592")
  expect(done).toHaveBeenCalledWith("481592")
})

test("the phone's code suggestion lands in the first box and spreads", () => {
  render(<Harness onComplete={() => {}} />)
  fireEvent.change(box(1), { target: { value: "481592" } })
  expect(box(6).value).toBe("2")
})

test("backspace on an empty box clears the previous one and goes back", () => {
  render(<Harness onComplete={() => {}} />)
  fireEvent.change(box(1), { target: { value: "4" } })
  fireEvent.change(box(2), { target: { value: "8" } })
  fireEvent.keyDown(box(3), { key: "Backspace" })
  expect(screen.getByTestId("code").textContent).toBe("4")
  expect(document.activeElement).toBe(box(2))
})
