import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { NextRequest } from "next/server"

export interface StoredChatMessage {
  id: string
  content: string
  message_type: "user" | "bot"
  created_at: string
  has_code?: boolean
  utility_version_id?: string
  prototype_id?: string
  prototype_title?: string
}

export interface StoredConversation {
  id: string
  title: string
  lastMessage: string
  timestamp: string
  messageCount: number
  context_type?: string
  context_id?: string
  context_title?: string
  messages: StoredChatMessage[]
}

interface ChatHistoryStore {
  conversations: StoredConversation[]
}

const HISTORY_BUCKET = "utilities-files"

/** Create a Supabase admin client when credentials are available. */
export function getHistorySupabaseClient(): SupabaseClient | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes("placeholder")) {
    return null
  }
  return createClient(supabaseUrl, serviceRoleKey)
}

/** Resolve an authenticated user ID from the Bearer token, falling back to 'guest'. */
export async function resolveOwnerKey(request: NextRequest, supabase: SupabaseClient): Promise<string> {
  try {
    const authHeader = request.headers.get("authorization")
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim()
      if (token) {
        const {
          data: { user },
        } = await supabase.auth.getUser(token)
        if (user?.id) return user.id
      }
    }
  } catch {
    // Fall back to guest namespace when unauthenticated.
  }
  return "guest"
}

function getHistoryPath(ownerKey: string): string {
  const safeKey = ownerKey.replace(/[^a-zA-Z0-9_-]/g, "_")
  return `ai-chat-history/${safeKey}.json`
}

/** Load persisted conversation store for the given owner from Supabase Storage. */
export async function loadChatStore(supabase: SupabaseClient, ownerKey: string): Promise<ChatHistoryStore> {
  try {
    const { data, error } = await supabase.storage.from(HISTORY_BUCKET).download(getHistoryPath(ownerKey))
    if (!error && data) {
      const parsed = JSON.parse(await data.text())
      if (Array.isArray(parsed?.conversations)) {
        return { conversations: parsed.conversations }
      }
    }
  } catch {
    // First-time load with no history file yet.
  }
  return { conversations: [] }
}

/** Persist conversation store back to Supabase Storage. */
export async function saveChatStore(
  supabase: SupabaseClient,
  ownerKey: string,
  store: ChatHistoryStore,
): Promise<boolean> {
  const { error } = await supabase.storage.from(HISTORY_BUCKET).upload(getHistoryPath(ownerKey), JSON.stringify(store), {
    contentType: "application/json",
    upsert: true,
  })
  if (error) {
    console.warn("[Chat-History] Failed to persist chat history:", error.message)
    return false
  }
  return true
}

/** Produce sidebar-friendly conversation summaries sorted newest first. */
export function summarizeConversations(conversations: StoredConversation[]) {
  return [...conversations]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .map(({ messages: _messages, ...summary }) => summary)
}
