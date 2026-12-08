import { timingSafeEqual } from "crypto"

/** A request from the server itself: it carries AUTH_SECRET in x-operator-secret. */
export function isOperator(request: Request): boolean {
  const secret = process.env.AUTH_SECRET
  const given = request.headers.get("x-operator-secret") ?? ""
  return !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret))
}
