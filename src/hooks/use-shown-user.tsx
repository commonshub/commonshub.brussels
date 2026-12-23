"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useSession } from "next-auth/react"

/** Who the top bar shows. `avatar`: a Discord avatar hash, or a full address. */
export type ShownUser = {
  discordId?: string
  username?: string
  name?: string | null
  email?: string | null
  avatar?: string | null
  testMode?: boolean
  roleDetails?: Array<{ id: string; name: string }>
}

let viewed: ShownUser | null = null
const listeners = new Set<() => void>()
function show(user: ShownUser | null) {
  viewed = user
  for (const fn of listeners) fn()
}
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))

/**
 * On an admin's view of someone's dashboard (/?as=): the top bar shows that person too, while
 * the page is open. Only what's shown: the session, and everything done with it, stays the admin's.
 */
export function ViewingAs({ discordId, username, name, email, avatar }: Pick<ShownUser, "discordId" | "username" | "name" | "email" | "avatar">) {
  useEffect(() => {
    show({ discordId, username, name, email, avatar })
    return () => show(null)
  }, [discordId, username, name, email, avatar])
  return null
}

/** The person the top bar shows: who's signed in, or who an admin is looking at (`viewing`). */
export function useShownUser(): { user: ShownUser | null; viewing: boolean; status: "loading" | "authenticated" | "unauthenticated" } {
  const { data: session, status } = useSession()
  const other = useSyncExternalStore(subscribe, () => viewed, () => null)
  // Only for someone signed in: signing out elsewhere ends the view too.
  if (other && session?.user) return { user: other, viewing: true, status }
  return { user: (session?.user as ShownUser | undefined) ?? null, viewing: false, status }
}

export const avatarUrlOf = (u: ShownUser): string | undefined => (!u.avatar ? undefined : u.avatar.startsWith("http") ? u.avatar : `https://cdn.discordapp.com/avatars/${u.discordId}/${u.avatar}.png`)
