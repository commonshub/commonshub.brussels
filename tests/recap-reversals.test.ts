import { tokenLines, type TokenTx } from "@/lib/monthly-recap"

const ME = "0xa6f29e8afdd08d518df119e08c1d1afb3730871d"
const acc = (a: string) => `ethereum:42220:address:${a}`
const NOV30 = 1796061243
const DEC1 = 1796163533
// The two of 30 Nov – 1 Dec 2026: sent to an address that's no member's, issued back the next day.
const sent: TokenTx = { accountId: acc(ME), counterparty: "0xde2cacb0c166d9e0abde1fa4eb51720c40ea6273", currency: "CHT", type: "DEBIT", amount: -1179.541667, timestamp: NOV30, metadata: {} }
const back: TokenTx = { accountId: acc(ME), counterparty: "0x0000000000000000000000000000000000000000", currency: "CHT", type: "MINT", amount: 1179.541667, timestamp: DEC1, metadata: {} }
const shift: TokenTx = { accountId: acc(ME), currency: "CHT", type: "MINT", amount: 3, timestamp: DEC1 + 60, metadata: { t: "shift" } }

test("tokens sent away and issued back with no reason are a correction: neither shows", () => {
  const { received, spent } = tokenLines([sent, back, shift], ME)
  expect(spent).toEqual([])
  expect(received.map((l) => l.amount)).toEqual([3])
})

test("across two months (a monthly recap): the other month finds its pair", () => {
  expect(tokenLines([sent], ME, new Map(), [], [back]).spent).toEqual([])
  expect(tokenLines([back, shift], ME, new Map(), [], [sent]).received.map((l) => l.amount)).toEqual([3])
})

test("still shown: a transfer to a member, a mint with a reason, the same amount weeks later", () => {
  const toLeen: TokenTx = { ...sent, counterparty: "0x1111111111111111111111111111111111111111" }
  const names = new Map([["0x1111111111111111111111111111111111111111", "Leen"]])
  expect(tokenLines([toLeen, back], ME, names).spent).toHaveLength(1)
  expect(tokenLines([sent, { ...back, metadata: { description: "Contributions during November" } }], ME).spent).toHaveLength(1)
  expect(tokenLines([sent, { ...back, timestamp: NOV30 + 30 * 86_400 }], ME).spent).toHaveLength(1)
})
