import { toZonedTime } from "date-fns-tz"

/** /YYYY/MM/DD for today in Brussels, whatever the server clock's zone. */
export function todayPath(now = new Date()): string {
  const d = toZonedTime(now, "Europe/Brussels")
  return `/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`
}
