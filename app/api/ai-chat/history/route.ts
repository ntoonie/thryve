import { type NextRequest, NextResponse } from "next/server"
import {
  getHistorySupabaseClient,
  loadChatStore,
  resolveOwnerKey,
  saveChatStore,
  summarizeConversations,
  type StoredChatMessage,
} from "@/lib/chat-history"
import { sanitizeString } from "@/lib/security"

export const dynamic = "force-dynamic"
export const revalidate = 0

export async function GET(request: NextRequest) {
  try {
    const supabase = getHistorySupabaseClient()
    if (!supabase) {
      return NextResponse.json({ success: true, conversations: [], messages: [] })
    }

    const ownerKey = await resolveOwnerKey(request, supabase)
    const store = await loadChatStore(supabase, ownerKey)
    const { searchParams } = new URL(request.url)
    const conversationId = searchParams.get("conversationId")

    if (conversationId) {
      const conv = store.conversations.find((c) => c.id === conversationId)
      return NextResponse.json({
        success: true,
        conversation: conv ? { ...conv, messages: undefined } : null,
        messages: conv?.messages || [],
      })
    }

    return NextResponse.json({
      success: true,
      conversations: summarizeConversations(store.conversations),
    })
  } catch (error: any) {
    console.error("[Chat-History GET] Error:", error)
    return NextResponse.json({ error: error?.message || "Failed to load chat history" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { conversationId, message, contextType, contextId, contextTitle } = body

    if (!conversationId || !message?.content) {
      return NextResponse.json({ error: "conversationId and message are required" }, { status: 400 })
    }

    const supabase = getHistorySupabaseClient()
    if (!supabase) {
      return NextResponse.json({ success: true, persisted: false })
    }

    const ownerKey = await resolveOwnerKey(request, supabase)
    const store = await loadChatStore(supabase, ownerKey)

    const cleanContent = sanitizeString(String(message.content), { maxLength: 100_000 })
    const cleanMsg: StoredChatMessage = {
      id: String(message.id || `msg-${Date.now()}`),
      content: cleanContent,
      message_type: message.message_type === "user" ? "user" : "bot",
      created_at: message.created_at || new Date().toISOString(),
      has_code: Boolean(message.has_code),
      utility_version_id: message.utility_version_id || undefined,
      prototype_id: message.prototype_id || undefined,
      prototype_title: message.prototype_title ? sanitizeString(String(message.prototype_title), { maxLength: 200 }) : undefined,
    }

    let conv = store.conversations.find((c) => c.id === conversationId)
    if (!conv) {
      const firstTitle =
        cleanMsg.message_type === "user"
          ? cleanContent.slice(0, 60) + (cleanContent.length > 60 ? "..." : "")
          : contextTitle || "New Chat"

      conv = {
        id: String(conversationId),
        title: firstTitle,
        lastMessage: cleanContent.slice(0, 120),
        timestamp: cleanMsg.created_at,
        messageCount: 0,
        context_type: contextType ? sanitizeString(contextType, { maxLength: 50 }) : "general",
        context_id: contextId ? sanitizeString(contextId, { maxLength: 200 }) : undefined,
        context_title: contextTitle ? sanitizeString(contextTitle, { maxLength: 200 }) : undefined,
        messages: [],
      }
      store.conversations.unshift(conv)
    }

    // Deduplicate on message id so retries never duplicate rows
    const existingIdx = conv.messages.findIndex((m) => m.id === cleanMsg.id)
    if (existingIdx >= 0) {
      conv.messages[existingIdx] = cleanMsg
    } else {
      conv.messages.push(cleanMsg)
    }

    if (conv.messages.length === 1 && cleanMsg.message_type === "user") {
      conv.title = cleanContent.slice(0, 60) + (cleanContent.length > 60 ? "..." : "")
    }
    conv.lastMessage = cleanContent.slice(0, 120)
    conv.timestamp = cleanMsg.created_at
    conv.messageCount = conv.messages.length
    if (contextType) conv.context_type = contextType
    if (contextId) conv.context_id = contextId
    if (contextTitle) conv.context_title = contextTitle

    await saveChatStore(supabase, ownerKey, store)

    return NextResponse.json({
      success: true,
      persisted: true,
      conversations: summarizeConversations(store.conversations),
    })
  } catch (error: any) {
    console.error("[Chat-History POST] Error:", error)
    return NextResponse.json({ error: error?.message || "Failed to save chat history" }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const conversationId = searchParams.get("conversationId")
    if (!conversationId) {
      return NextResponse.json({ error: "conversationId is required" }, { status: 400 })
    }

    const supabase = getHistorySupabaseClient()
    if (!supabase) {
      return NextResponse.json({ success: true })
    }

    const ownerKey = await resolveOwnerKey(request, supabase)
    const store = await loadChatStore(supabase, ownerKey)
    store.conversations = store.conversations.filter((c) => c.id !== conversationId)
    await saveChatStore(supabase, ownerKey, store)

    return NextResponse.json({
      success: true,
      conversations: summarizeConversations(store.conversations),
    })
  } catch (error: any) {
    console.error("[Chat-History DELETE] Error:", error)
    return NextResponse.json({ error: error?.message || "Failed to delete conversation" }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const { conversationId, title } = body
    const cleanTitle = sanitizeString(String(title || ""), { maxLength: 120 }).trim()
    if (!conversationId || !cleanTitle) {
      return NextResponse.json({ error: "conversationId and title are required" }, { status: 400 })
    }

    const supabase = getHistorySupabaseClient()
    if (!supabase) {
      return NextResponse.json({ success: true })
    }

    const ownerKey = await resolveOwnerKey(request, supabase)
    const store = await loadChatStore(supabase, ownerKey)
    const conv = store.conversations.find((c) => c.id === conversationId)
    if (!conv) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 })
    }

    conv.title = cleanTitle
    await saveChatStore(supabase, ownerKey, store)

    return NextResponse.json({
      success: true,
      conversations: summarizeConversations(store.conversations),
    })
  } catch (error: any) {
    console.error("[Chat-History PATCH] Error:", error)
    return NextResponse.json({ error: error?.message || "Failed to rename conversation" }, { status: 500 })
  }
}
