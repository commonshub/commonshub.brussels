import { GET } from "@/app/booking/[code]/route"

const call = (code: string) => GET(new Request(`https://commonshub.brussels/booking/${code}`), { params: Promise.resolve({ code }) })

test("a short pass link forwards the code to the bot, nothing else", async () => {
  process.env.TOKEN_BOT_URL = "https://backend.commonshub.brussels"
  const r = await call("bRS6XGpc")
  expect(r.status).toBe(302)
  expect(r.headers.get("location")).toBe("https://backend.commonshub.brussels/p/bRS6XGpc")
  expect((await call("../etc")).status).toBe(404)
  expect((await call("waytoolongcode")).status).toBe(404)
})
