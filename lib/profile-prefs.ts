import type { SupabaseClient } from "@supabase/supabase-js"

export interface ProfilePrefs {
  dailyPrototypes: number
  notifications: boolean
}

const DEFAULT_PREFS: ProfilePrefs = {
  dailyPrototypes: 10,
  notifications: true,
}

export function getProfilePrefsKey(userId: string | null | undefined): string {
  return `thryve.profile_prefs.${userId || "guest"}`
}

export function readProfilePrefs(userId?: string | null): ProfilePrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS
  try {
    const raw = localStorage.getItem(getProfilePrefsKey(userId))
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw)
    return {
      dailyPrototypes: typeof parsed.dailyPrototypes === "number" ? parsed.dailyPrototypes : DEFAULT_PREFS.dailyPrototypes,
      notifications: typeof parsed.notifications === "boolean" ? parsed.notifications : DEFAULT_PREFS.notifications,
    }
  } catch {
    return DEFAULT_PREFS
  }
}

export function writeProfilePrefs(userId: string | null | undefined, patch: Partial<ProfilePrefs>): ProfilePrefs {
  const next = { ...readProfilePrefs(userId), ...patch }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(getProfilePrefsKey(userId), JSON.stringify(next))
    } catch {
      // Ignore storage write failures
    }
  }
  return next
}

/** Check whether auto-generation is still below the user's configured daily prototype limit. */
export async function canAutoGenerateMoreToday(
  supabase: SupabaseClient,
  userId: string | null | undefined,
): Promise<{ allowed: boolean; todayCount: number; limit: number }> {
  const { dailyPrototypes: limit } = readProfilePrefs(userId)
  if (!userId) return { allowed: true, todayCount: 0, limit }

  try {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    const { count } = await supabase
      .from("prototypes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", startOfDay.toISOString())

    const todayCount = count ?? 0
    return { allowed: todayCount < limit, todayCount, limit }
  } catch {
    return { allowed: true, todayCount: 0, limit }
  }
}

/** Trigger a browser notification if supported, granted, and enabled in user preferences. */
export function notifyIfEnabled(title: string, body: string, userId?: string | null): void {
  if (typeof window === "undefined" || !("Notification" in window)) return
  const { notifications } = readProfilePrefs(userId)
  if (!notifications || Notification.permission !== "granted") return
  try {
    new Notification(title, { body, icon: "/icon-192x192.png" })
  } catch {
    // Ignore restricted environments
  }
}
