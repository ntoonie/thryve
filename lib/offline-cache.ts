"use client"

const CACHE_PREFIX = "thryve.offline."
export const OFFLINE_CACHE_NAME = "thryve-offline-v1"

export const OFFLINE_KEYS = {
  AUTH_USER: `${CACHE_PREFIX}auth_user`,
  PROFILE: `${CACHE_PREFIX}profile`,
  PROTOTYPES: `${CACHE_PREFIX}prototypes`,
  UTILITIES: `${CACHE_PREFIX}utilities`,
  CHAT_CONVERSATIONS: `${CACHE_PREFIX}chat_conversations`,
  CHAT_MESSAGES_PREFIX: `${CACHE_PREFIX}chat_messages:`,
  TRENDS: `${CACHE_PREFIX}trends`,
  NEWS: `${CACHE_PREFIX}news`,
  WORKSPACES: `${CACHE_PREFIX}workspaces`,
} as const

export interface CachedAuthUser {
  id: string
  email: string | null
  user_metadata?: Record<string, any>
}

export interface CachedProfile {
  first_name: string | null
  last_name: string | null
  auto_generate_prototypes: boolean | null
}

export interface CachedNewsPayload {
  items: any[]
  updatedAt: string | null
}

function getStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function isBrowserOnline(): boolean {
  if (typeof navigator === "undefined") return true
  return navigator.onLine !== false
}

export function isNetworkOfflineError(error: unknown): boolean {
  if (!isBrowserOnline()) return true
  if (!(error instanceof Error)) return false
  const msg = error.message.toLowerCase()
  return (
    error.name === "TypeError" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("load failed") ||
    msg.includes("network request failed") ||
    msg.includes("offline")
  )
}

export function saveCachedJson<T>(key: string, value: T, customStorage?: Storage): boolean {
  const storage = getStorage(customStorage)
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch (err) {
    console.warn("[OfflineCache] Failed to persist", key, err)
    return false
  }
}

export function readCachedJson<T>(key: string, customStorage?: Storage): T | null {
  const storage = getStorage(customStorage)
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export function removeCachedKey(key: string, customStorage?: Storage): void {
  const storage = getStorage(customStorage)
  if (!storage) return
  try {
    storage.removeItem(key)
  } catch {
    // Ignore storage removal errors
  }
}

export function saveCachedAuthUser(user: CachedAuthUser, customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.AUTH_USER, user, customStorage)
}

export function getCachedAuthUser(customStorage?: Storage): CachedAuthUser | null {
  return readCachedJson<CachedAuthUser>(OFFLINE_KEYS.AUTH_USER, customStorage)
}

export function clearCachedAuthUser(customStorage?: Storage): void {
  removeCachedKey(OFFLINE_KEYS.AUTH_USER, customStorage)
}

export function saveCachedProfile(profile: CachedProfile, customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.PROFILE, profile, customStorage)
}

export function getCachedProfile(customStorage?: Storage): CachedProfile | null {
  return readCachedJson<CachedProfile>(OFFLINE_KEYS.PROFILE, customStorage)
}

export function saveCachedPrototypes<T>(prototypes: T[], customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.PROTOTYPES, prototypes, customStorage)
}

export function getCachedPrototypes<T>(customStorage?: Storage): T[] {
  return readCachedJson<T[]>(OFFLINE_KEYS.PROTOTYPES, customStorage) || []
}

export function saveCachedUtilities<T>(utilities: T[], customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.UTILITIES, utilities, customStorage)
}

export function getCachedUtilities<T>(customStorage?: Storage): T[] {
  return readCachedJson<T[]>(OFFLINE_KEYS.UTILITIES, customStorage) || []
}

export function saveCachedChatConversations<T>(conversations: T[], customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.CHAT_CONVERSATIONS, conversations, customStorage)
}

export function getCachedChatConversations<T>(customStorage?: Storage): T[] {
  return readCachedJson<T[]>(OFFLINE_KEYS.CHAT_CONVERSATIONS, customStorage) || []
}

export function saveCachedChatMessages<T>(
  conversationId: string,
  messages: T[],
  customStorage?: Storage,
): boolean {
  if (!conversationId) return false
  return saveCachedJson(`${OFFLINE_KEYS.CHAT_MESSAGES_PREFIX}${conversationId}`, messages, customStorage)
}

export function getCachedChatMessages<T>(conversationId: string, customStorage?: Storage): T[] {
  if (!conversationId) return []
  return readCachedJson<T[]>(`${OFFLINE_KEYS.CHAT_MESSAGES_PREFIX}${conversationId}`, customStorage) || []
}

export function saveCachedTrends<T>(trends: T[], customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.TRENDS, trends, customStorage)
}

export function getCachedTrends<T>(customStorage?: Storage): T[] {
  return readCachedJson<T[]>(OFFLINE_KEYS.TRENDS, customStorage) || []
}

export function saveCachedNews(payload: CachedNewsPayload, customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.NEWS, payload, customStorage)
}

export function getCachedNews(customStorage?: Storage): CachedNewsPayload | null {
  return readCachedJson<CachedNewsPayload>(OFFLINE_KEYS.NEWS, customStorage)
}

export function saveCachedWorkspaces<T>(workspaces: T[], customStorage?: Storage): boolean {
  return saveCachedJson(OFFLINE_KEYS.WORKSPACES, workspaces, customStorage)
}

export function getCachedWorkspaces<T>(customStorage?: Storage): T[] {
  return readCachedJson<T[]>(OFFLINE_KEYS.WORKSPACES, customStorage) || []
}

export function clearUserOfflineCaches(customStorage?: Storage): void {
  const storage = getStorage(customStorage)
  if (!storage) return
  try {
    const keysToDelete: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k && k.startsWith(CACHE_PREFIX)) {
        keysToDelete.push(k)
      }
    }
    keysToDelete.forEach((k) => storage.removeItem(k))
  } catch {
    // Fallback explicit removal
    Object.values(OFFLINE_KEYS).forEach((k) => removeCachedKey(k, storage))
  }
}

/**
 * Pre-warms Cache Storage with GET responses (e.g., prototype & dashboard HTML previews)
 * so previously generated artifacts load seamlessly offline inside iframes.
 */
export async function prewarmOfflineUrls(urls: string[]): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window) || !isBrowserOnline()) return
  const unique = Array.from(
    new Set(urls.filter((u) => typeof u === "string" && u.startsWith("/api/"))),
  ).slice(0, 20)
  if (unique.length === 0) return

  try {
    const cache = await window.caches.open(OFFLINE_CACHE_NAME)
    await Promise.allSettled(
      unique.map(async (url) => {
        const existing = await cache.match(url)
        if (existing) return
        const res = await fetch(url, { credentials: "same-origin" })
        if (res.ok) {
          await cache.put(url, res.clone())
        }
      }),
    )
  } catch (err) {
    console.warn("[OfflineCache] Pre-warm skipped:", err)
  }
}
