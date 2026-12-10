import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const storageState = vi.hoisted(() => ({
  files: new Map<string, string>(),
  userId: null as string | null,
}))

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) =>
        storageState.userId && token === "valid-token"
          ? { data: { user: { id: storageState.userId } }, error: null }
          : { data: { user: null }, error: { message: "invalid" } },
    },
    storage: {
      from: () => ({
        download: async (path: string) => {
          const val = storageState.files.get(path)
          if (!val) return { data: null, error: { message: "Not found" } }
          return { data: { text: async () => val }, error: null }
        },
        upload: async (path: string, body: string) => {
          storageState.files.set(path, body)
          return { data: { path }, error: null }
        },
      }),
    },
  }),
}))

import { DELETE, GET, PATCH, POST } from "@/app/api/ai-chat/history/route"

beforeEach(() => {
  storageState.files.clear()
  storageState.userId = null
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co")
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role")
})

describe("/api/ai-chat/history", () => {
  it("saves and loads general, analytics, and trend conversations for guest and authenticated users", async () => {
    const saveRes = await POST(
      new NextRequest("http://localhost/api/ai-chat/history", {
        method: "POST",
        body: JSON.stringify({
          conversationId: "conv-1",
          contextType: "utility",
          contextId: "util-1",
          contextTitle: "saas_product_metrics.csv",
          message: { id: "m1", content: "Analyze churn", message_type: "user", created_at: "2026-12-10T01:00:00Z" },
        }),
      }),
    )
    expect(saveRes.status).toBe(200)
    const saved = await saveRes.json()
    expect(saved.conversations).toHaveLength(1)
    expect(saved.conversations[0]).toMatchObject({
      id: "conv-1",
      context_type: "utility",
      context_id: "util-1",
      context_title: "saas_product_metrics.csv",
      messageCount: 1,
    })

    const listRes = await GET(new NextRequest("http://localhost/api/ai-chat/history"))
    expect(listRes.status).toBe(200)
    expect((await listRes.json()).conversations).toHaveLength(1)

    const msgRes = await GET(new NextRequest("http://localhost/api/ai-chat/history?conversationId=conv-1"))
    expect(msgRes.status).toBe(200)
    expect((await msgRes.json()).messages).toHaveLength(1)
  })

  it("isolates authenticated user history from guest history and supports deletion", async () => {
    storageState.userId = "user-123"
    await POST(
      new NextRequest("http://localhost/api/ai-chat/history", {
        method: "POST",
        headers: { authorization: "Bearer valid-token" },
        body: JSON.stringify({
          conversationId: "conv-auth",
          message: { id: "m1", content: "Private question", message_type: "user" },
        }),
      }),
    )

    const guestList = await GET(new NextRequest("http://localhost/api/ai-chat/history"))
    expect((await guestList.json()).conversations).toHaveLength(0)

    const authList = await GET(
      new NextRequest("http://localhost/api/ai-chat/history", {
        headers: { authorization: "Bearer valid-token" },
      }),
    )
    expect((await authList.json()).conversations).toHaveLength(1)

    const delRes = await DELETE(
      new NextRequest("http://localhost/api/ai-chat/history?conversationId=conv-auth", {
        method: "DELETE",
        headers: { authorization: "Bearer valid-token" },
      }),
    )
    expect(delRes.status).toBe(200)
    expect((await delRes.json()).conversations).toHaveLength(0)
  })

  it("returns 400 when conversationId or message content is missing", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/ai-chat/history", {
        method: "POST",
        body: JSON.stringify({ conversationId: "c1" }),
      }),
    )
    expect(res.status).toBe(400)
  })

  it("renames an existing conversation via PATCH", async () => {
    await POST(
      new NextRequest("http://localhost/api/ai-chat/history", {
        method: "POST",
        body: JSON.stringify({
          conversationId: "conv-r",
          message: { id: "m1", content: "Original message", message_type: "user" },
        }),
      }),
    )

    const patchRes = await PATCH(
      new NextRequest("http://localhost/api/ai-chat/history", {
        method: "PATCH",
        body: JSON.stringify({ conversationId: "conv-r", title: "Fintech Strategy" }),
      }),
    )
    expect(patchRes.status).toBe(200)
    const json = await patchRes.json()
    expect(json.conversations[0].title).toBe("Fintech Strategy")
  })
})
