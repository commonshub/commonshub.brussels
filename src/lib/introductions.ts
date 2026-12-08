import { getChannelMessages, isDiscordConfigured } from "@/lib/discord"
import settings from "@/settings/settings.json"

/** #introductions, where members introduce themselves (chb copies them onto profiles). */
export const INTRODUCTIONS_CHANNEL = settings.discord.channels.introductions
export const introductionsUrl = () => `https://discord.com/channels/${settings.discord.guildId}/${INTRODUCTIONS_CHANNEL}`

const TTL = 10 * 60_000
const MAX_PAGES = 30
let cache: { at: number; authors: Set<string> } | null = null
let loading: Promise<Set<string>> | null = null

/** Who has posted in #introductions (Discord ids), from the channel's history, cached ten minutes. */
async function authors(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL) return cache.authors
  loading ??= (async () => {
    const out = new Set<string>()
    let before: string | undefined
    for (let page = 0; page < MAX_PAGES; page++) {
      const msgs = (await getChannelMessages(INTRODUCTIONS_CHANNEL, { limit: 100, before })) as Array<{ id: string; author?: { id?: string } }>
      for (const m of msgs) if (m.author?.id) out.add(m.author.id)
      if (msgs.length < 100) break
      before = msgs[msgs.length - 1].id
    }
    cache = { at: Date.now(), authors: out }
    return out
  })().finally(() => {
    loading = null
  })
  return loading
}

/** Whether they introduced themselves on Discord; null when we can't tell (no bot, Discord down): don't ask then. */
export async function hasIntroduced(discordId: string): Promise<boolean | null> {
  if (!INTRODUCTIONS_CHANNEL || !isDiscordConfigured()) return null
  return authors()
    .then((a) => a.has(discordId))
    .catch(() => null)
}
