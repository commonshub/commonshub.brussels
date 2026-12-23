/**
 * Centralized Discord API client with rate limiting, caching, and logging
 */

import { matchMembers, type NamedMember } from "./member-match"

const DISCORD_API_BASE = "https://discord.com/api/v10"

// Track all API calls for debugging
let callCount = 0

const CACHE_TTL = 60 * 60 * 1000 // 1 hour in milliseconds
const responseCache = new Map<string, { data: unknown; timestamp: number }>()

interface RateLimitResponse {
  message: string
  retry_after: number
  global: boolean
}

/**
 * Generate a cache key from endpoint and method
 */
function getCacheKey(endpoint: string, method: string): string {
  return `${method}:${endpoint}`
}

/**
 * Check if cached response is still valid
 */
function getCachedResponse(cacheKey: string): unknown | null {
  const cached = responseCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    console.log(`[v2] Discord API cache HIT: ${cacheKey}`)
    return cached.data
  }
  if (cached) {
    // Expired, remove from cache
    responseCache.delete(cacheKey)
  }
  return null
}

/**
 * Store response in cache
 */
function setCachedResponse(cacheKey: string, data: unknown): void {
  responseCache.set(cacheKey, { data, timestamp: Date.now() })
  console.log(`[v2] Discord API cache SET: ${cacheKey} (cache size: ${responseCache.size})`)
}

/**
 * Make a Discord API request with automatic rate limit handling and caching for GET requests
 */
export async function discordFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const token = process.env.DISCORD_BOT_TOKEN

  if (!token) {
    throw new Error("DISCORD_BOT_TOKEN not configured")
  }

  const url = endpoint.startsWith("http") ? endpoint : `${DISCORD_API_BASE}${endpoint}`
  const method = options.method || "GET"

  const cacheKey = getCacheKey(endpoint, method)
  // `cache: "no-store"`: what Discord says now, not this hour's copy.
  const cacheable = method === "GET" && options.cache !== "no-store"
  if (cacheable) {
    const cachedData = getCachedResponse(cacheKey)
    if (cachedData !== null) {
      // Return a mock Response with cached data
      return new Response(JSON.stringify(cachedData), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Cache": "HIT" },
      })
    }
  }

  const fetchWithRetry = async (attempt = 1): Promise<Response> => {
    callCount++
    const callId = callCount

    console.log(`[v2] Discord API call #${callId}: ${method} ${endpoint}`)

    const response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
        ...options.headers,
      },
    })

    // Handle rate limiting
    if (response.status === 429) {
      const data: RateLimitResponse = await response.json()
      // Round up and add a small buffer
      const waitTime = Math.ceil(data.retry_after * 1000) + 100

      console.log(`[v2] Discord API call #${callId}: Rate limited, waiting ${waitTime}ms (attempt ${attempt}/3)`)

      if (attempt >= 3) {
        console.error(`[v2] Discord API call #${callId}: Max retries exceeded`)
        throw new Error(`Discord rate limit exceeded after ${attempt} attempts`)
      }

      await new Promise((resolve) => setTimeout(resolve, waitTime))
      return fetchWithRetry(attempt + 1)
    }

    console.log(`[v2] Discord API call #${callId}: ${response.status} ${response.statusText}`)

    if (cacheable && response.ok) {
      const clonedResponse = response.clone()
      const data = await clonedResponse.json()
      setCachedResponse(cacheKey, data)
    }

    return response
  }

  return fetchWithRetry()
}

/**
 * GET request to Discord API
 */
export async function discordGet(endpoint: string): Promise<Response> {
  return discordFetch(endpoint, { method: "GET" })
}

/**
 * POST request to Discord API
 */
export async function discordPost(endpoint: string, body: unknown): Promise<Response> {
  return discordFetch(endpoint, {
    method: "POST",
    body: JSON.stringify(body),
  })
}

/**
 * Get guild info with member count
 */
export async function getGuild(guildId: string) {
  const response = await discordGet(`/guilds/${guildId}?with_counts=true`)
  if (!response.ok) {
    throw new Error(`Failed to get guild: ${response.status}`)
  }
  return response.json()
}

/**
 * Get all channels in a guild
 */
export async function getGuildChannels(guildId: string) {
  const response = await discordGet(`/guilds/${guildId}/channels`)
  if (!response.ok) {
    throw new Error(`Failed to get channels: ${response.status}`)
  }
  return response.json()
}

/**
 * Get guild roles
 */
export async function getGuildRoles(guildId: string) {
  const response = await discordGet(`/guilds/${guildId}/roles`)
  if (!response.ok) {
    throw new Error(`Failed to get roles: ${response.status}`)
  }
  return response.json()
}

/**
 * Get guild members
 */
export async function getGuildMembers(guildId: string, limit = 1000) {
  const response = await discordGet(`/guilds/${guildId}/members?limit=${limit}`)
  if (!response.ok) {
    throw new Error(`Failed to get members: ${response.status}`)
  }
  return response.json()
}

/**
 * Get messages from a channel
 */
export async function getChannelMessages(channelId: string, options: { limit?: number; before?: string } = {}) {
  const params = new URLSearchParams()
  params.set("limit", String(options.limit || 100))
  if (options.before) {
    params.set("before", options.before)
  }

  const response = await discordGet(`/channels/${channelId}/messages?${params}`)
  if (!response.ok) {
    throw new Error(`Failed to get messages: ${response.status}`)
  }
  return response.json()
}

/**
 * Get reactions for a message
 * @param channelId - The channel ID
 * @param messageId - The message ID
 * @param emoji - The emoji to get reactions for (URL-encoded, e.g., "👍" or "name:id" for custom emojis)
 * @param options - Optional parameters (limit, after)
 */
export async function getMessageReactions(
  channelId: string,
  messageId: string,
  emoji: string,
  options: { limit?: number; after?: string } = {},
) {
  const params = new URLSearchParams()
  if (options.limit) {
    params.set("limit", String(options.limit))
  }
  if (options.after) {
    params.set("after", options.after)
  }

  const encodedEmoji = encodeURIComponent(emoji)
  const queryString = params.toString() ? `?${params}` : ""
  const response = await discordGet(`/channels/${channelId}/messages/${messageId}/reactions/${encodedEmoji}${queryString}`)

  if (!response.ok) {
    throw new Error(`Failed to get reactions: ${response.status}`)
  }
  return response.json()
}

/**
 * Create a thread in a channel
 */
export async function createThread(channelId: string, options: { name: string; type?: number }) {
  const response = await discordPost(`/channels/${channelId}/threads`, {
    name: options.name.substring(0, 100),
    type: options.type || 11, // Public thread
  })
  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to create thread: ${error}`)
  }
  return response.json()
}

/**
 * Send a message to a channel
 */
export async function sendMessage(channelId: string, content: string) {
  const response = await discordPost(`/channels/${channelId}/messages`, {
    content: content.slice(0, 2000), // Discord message limit
  })
  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to send message: ${error}`)
  }
  return response.json()
}

/**
 * Create a thread from a message
 */
export async function createThreadFromMessage(channelId: string, messageId: string, threadName: string) {
  const response = await discordPost(`/channels/${channelId}/messages/${messageId}/threads`, {
    name: threadName.slice(0, 100),
    auto_archive_duration: 10080, // 7 days
  })
  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to create thread: ${error}`)
  }
  return response.json()
}

/**
 * Create a Discord thread by first posting a message, then creating a thread from it
 * This is the original helper function for compatibility
 */
export async function createDiscordThread(
  channelId: string,
  threadName: string,
  content: string,
): Promise<{ success: boolean; threadId?: string; error?: string }> {
  if (!isDiscordConfigured()) {
    console.error("DISCORD_BOT_TOKEN not configured")
    return { success: false, error: "Discord bot token not configured" }
  }

  try {
    // Create a message first
    const message = await sendMessage(channelId, content)

    // Create a thread from the message
    const thread = await createThreadFromMessage(channelId, message.id, threadName)

    return { success: true, threadId: thread.id }
  } catch (error) {
    console.error("Error creating Discord thread:", error)
    return { success: false, error: String(error) }
  }
}

/**
 * Helper to check if Discord is configured
 */
export function isDiscordConfigured(): boolean {
  return !!process.env.DISCORD_BOT_TOKEN
}

export interface GuildMemberMatch {
  id: string
  username: string
  displayName: string
  avatar: string | null
}

/** Members whose username or nickname starts with `query` (Discord's member search), bots left out. */
export async function searchGuildMembers(guildId: string, query: string, limit = 12): Promise<GuildMemberMatch[]> {
  const res = await discordGet(`/guilds/${guildId}/members/search?${new URLSearchParams({ query, limit: String(Math.min(100, limit * 2)) })}`)
  if (!res.ok) throw new Error(`Discord member search failed: ${res.status}`)
  const members = (await res.json()) as Array<{ nick?: string | null; avatar?: string | null; user: { id: string; username: string; global_name?: string | null; avatar?: string | null; bot?: boolean } }>
  return members
    .filter((m) => !m.user.bot)
    .slice(0, limit)
    .map((m) => ({
      id: m.user.id,
      username: m.user.username,
      displayName: (m.nick || m.user.global_name || m.user.username).slice(0, 60),
      avatar: m.user.avatar ? `https://cdn.discordapp.com/avatars/${m.user.id}/${m.user.avatar}.png?size=128` : null,
    }))
}

type RawMember = { nick?: string | null; avatar?: string | null; user: { id: string; username: string; global_name?: string | null; avatar?: string | null; bot?: boolean } }

const memberCache = new Map<string, { at: number; members: NamedMember[] }>()
const MEMBER_CACHE_MS = 10 * 60_000

/** Every human member of the server (paged by 1000), cached ten minutes. */
export async function listGuildMembers(guildId: string): Promise<NamedMember[]> {
  const cached = memberCache.get(guildId)
  if (cached && Date.now() - cached.at < MEMBER_CACHE_MS) return cached.members
  const all: RawMember[] = []
  let after = "0"
  for (let page = 0; page < 20; page++) {
    const res = await discordGet(`/guilds/${guildId}/members?limit=1000&after=${after}`)
    if (!res.ok) throw new Error(`Discord member list failed: ${res.status}`)
    const batch = (await res.json()) as RawMember[]
    all.push(...batch)
    if (batch.length < 1000) break
    after = batch[batch.length - 1].user.id
  }
  const members = all
    .filter((m) => !m.user.bot)
    .map((m) => ({
      id: m.user.id,
      username: m.user.username,
      displayName: (m.nick || m.user.global_name || m.user.username).slice(0, 60),
      avatar: m.user.avatar ? `https://cdn.discordapp.com/avatars/${m.user.id}/${m.user.avatar}.png?size=128` : null,
      names: [m.user.username, m.user.global_name, m.nick].filter((n): n is string => !!n),
    }))
  memberCache.set(guildId, { at: Date.now(), members })
  return members
}

/** Members whose username or name contains `query` anywhere; Discord's own search only matches the start. */
export async function findGuildMembers(guildId: string, query: string, limit = 12): Promise<NamedMember[]> {
  return matchMembers(await listGuildMembers(guildId), query, limit)
}

/** A direct message from the bot to one member. */
/** A DM; with `buttons`, link buttons under it (five at most, one row). */
export async function sendDirectMessage(userId: string, message: string | { content: string; buttons?: Array<{ label: string; url: string; emoji?: string }> }): Promise<boolean> {
  const channel = await discordPost("/users/@me/channels", { recipient_id: userId })
  if (!channel.ok) return false
  const { id } = (await channel.json()) as { id: string }
  const { content, buttons = [] } = typeof message === "string" ? { content: message } : message
  const components = buttons.length
    ? [{ type: 1, components: buttons.slice(0, 5).map((b) => ({ type: 2, style: 5, label: b.label, url: b.url, ...(b.emoji ? { emoji: { name: b.emoji } } : {}) })) }]
    : undefined
  const res = await discordPost(`/channels/${id}/messages`, { content, allowed_mentions: { parse: [] }, ...(components ? { components } : {}) })
  return res.ok
}


/**
 * Make someone a member on Discord: add them to the server if they are not in
 * it yet (with their OAuth token, which needs the guilds.join scope), and give
 * them a role. True once they have it.
 */
export async function grantGuildRole(guildId: string, userId: string, roleId: string, userAccessToken?: string): Promise<"granted" | "not-in-server" | "failed"> {
  if (userAccessToken) {
    // 201: added with the role; 204: already in the server (roles are not applied then).
    const res = await discordFetch(`/guilds/${guildId}/members/${userId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: userAccessToken, roles: [roleId] }),
    })
    if (res.status === 201) return "granted"
    if (res.status !== 204) console.error("[discord] could not add the member to the server:", res.status, (await res.text()).slice(0, 200))
  }
  const res = await discordFetch(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, { method: "PUT", headers: { "X-Audit-Log-Reason": "Paid membership (commonshub.brussels)" } })
  if (res.ok) return "granted"
  const detail = await res.text()
  console.error("[discord] could not give the role:", res.status, detail.slice(0, 200))
  // 10007 Unknown Member: they are not in the server (and no token that may add them).
  return res.status === 404 && detail.includes("10007") ? "not-in-server" : "failed"
}
