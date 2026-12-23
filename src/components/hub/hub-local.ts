import { dayKey } from "@/lib/events-board-format"
import { foldTasks, TASKLIST_ID } from "@/lib/hub-events"
import { isMine, orderTodos, type HubToday, type HubVisitor } from "@/lib/hub-types"
import type { HubSnapshot } from "./hub-store"

/**
 * What the screen shows: what the site said, with this device's own events on top. The todo list
 * is folded here from the device's copy of its events (as soon as it has them), so an action shows
 * the moment it's signed; check-ins and check-outs not on the site yet are added (the site reads
 * them only once they reach the relays: they're encrypted to it).
 */
export function withLocal(served: HubToday, local: HubSnapshot, myDiscordId?: string): HubToday {
  let data = served
  if (local.ready && TASKLIST_ID) {
    const trusted = new Set([...(served.trustedKeys ?? []), ...(local.pubkey ? [local.pubkey] : [])])
    const hidden = new Set(served.hiddenTaskIds ?? [])
    const tasks = foldTasks(local.tasks, TASKLIST_ID, { trusted }).tasks
    const mine = (t: (typeof tasks)[number]) => isMine(t, { myTaskKey: served.myTaskKey, discordId: myDiscordId, ...(served.me ? { deviceKey: local.pubkey } : {}) })
    data = {
      ...data,
      todos: orderTodos(tasks.filter((t) => !t.done && !hidden.has(t.id)), mine),
      doneToday: tasks.filter((t) => t.done && !!t.doneAt && dayKey(t.doneAt) === served.day).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
      todosUnavailable: false,
    }
  }
  const presence = [...local.recent, ...local.outbox].filter((i) => i.meta).sort((a, b) => a.event.created_at - b.event.created_at)
  if (!presence.length) return data
  let visitors: HubVisitor[] = [...data.visitors]
  let count = data.peopleCount
  for (const { meta } of presence) {
    const c = meta?.checkin
    if (c && dayKey(c.at) === served.day && !visitors.some((v) => v.key === c.key)) {
      const isMe = !!served.me && !!c.discordId && served.me.discordId === c.discordId
      visitors.push({ key: c.key, name: c.name, ...(c.discordId ? { discordId: c.discordId } : {}), avatar: isMe ? served.me!.avatar : null, arrivedAt: c.at, guest: !c.discordId })
      count++
    }
    const out = meta?.checkout
    if (out && visitors.some((v) => v.key === out.key)) {
      visitors = visitors.filter((v) => v.key !== out.key)
      count--
    }
  }
  return { ...data, visitors: served.trusted ? visitors : [], peopleCount: Math.max(0, served.trusted ? visitors.length : count) }
}
