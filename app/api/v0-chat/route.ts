import { type NextRequest, NextResponse } from "next/server"
import { generateWithFallback } from "@/lib/gemini"
import {
  extractUpdatedHtmlFromResponse,
  getSupabaseAdmin,
  loadPrototypeHistory,
  loadPrototypeRecord,
  savePrototypeHistory,
  summarizeRevisions,
  updatePrototypeCode,
  type PrototypeChatMessage,
  type PrototypeHistoryState,
  type PrototypeRecord,
} from "@/lib/prototype-revisions"
import { getClientIp, guardTextInput, rateLimit, sanitizeAndDetect } from "@/lib/security"

interface V0ChatRequest {
  action: "getHistory" | "sendMessage" | "createProject" | "updateProject" | "revertVersion" | "clearChat"
  chatId?: string
  prototypeId?: string
  revisionId?: string
  message?: string
  projectFiles?: { [key: string]: string }
  projectName?: string
}

function buildWelcomeMessage(prototype: PrototypeRecord | null, now: string): PrototypeChatMessage {
  if (!prototype) {
    return {
      id: "welcome-msg",
      content:
        "Hello! I am Yve, your Agentic AI Product and Prototyping Architect. How would you like to refine, test, or expand this prototype?",
      role: "assistant",
      createdAt: now,
    }
  }

  const codeNote = prototype.prototype_code
    ? "I have the live HTML/UI code and original brief loaded."
    : "I have the prototype details loaded."

  return {
    id: `welcome-${prototype.id}`,
    content: `Hi! I'm **Yve** and I have full context on **${prototype.title}** (${prototype.category || "Prototype"}). ${codeNote}\n\nAsk me anything about how it works, or tell me what UI, copy, layout, or interactive features you'd like to modify — every update is saved as a version you can revert to anytime.`,
    role: "assistant",
    createdAt: now,
  }
}

function buildPrototypeSystemInstruction(prototype: PrototypeRecord | null): string {
  if (!prototype) {
    return `You are Yve, an elite agentic AI product architect and UI/UX engineering mentor for Thryve. You are collaborating with a product creator or developer on interactive application prototypes and user flows.
Provide clear, constructive, and actionable advice on user journeys, frontend components, state management, UI polish, micro-interactions, or feature expansions. Keep responses concise, inspiring, and technically precise.`
  }

  const currentCode = prototype.prototype_code
    ? prototype.prototype_code.slice(0, 120_000)
    : "(No generated HTML code stored yet.)"

  return `You are Yve, an elite agentic AI product architect and principal UI/UX frontend engineer for Thryve.
You are actively inspecting and editing the following live interactive prototype:

- Prototype ID: ${prototype.id}
- Title: ${prototype.title}
- Category: ${prototype.category || "Fintech"}
- Description: ${prototype.description || "N/A"}
- Original Generation Prompt: ${prototype.prompt || "N/A"}

CURRENT LIVE PROTOTYPE CODE (HTML + Tailwind + JS):
\`\`\`html
${currentCode}
\`\`\`

BEHAVIOR RULES:
1. If the user asks a QUESTION, asks whether you have context, or asks for feedback/explanation WITHOUT requesting a code or visual modification:
   - Answer concisely and accurately using real details from the prototype code and brief above.
   - Do NOT emit the HTML code unless explicitly asked to modify or show code.
2. If the user asks to MODIFY, ADD, REMOVE, FIX, REDESIGN, STYLIZE, or UPDATE anything in the prototype:
   - First write a brief 1-3 sentence explanation of the exact changes made.
   - Then output the COMPLETE, self-contained, production-ready updated HTML document inside ONE \`\`\`html ... \`\`\` fenced block starting with \`<!DOCTYPE html>\` and ending with \`</html>\`.
   - NEVER use placeholders like "<!-- rest of code -->" or omit existing working sections, scripts, Tailwind CDN, Lucide CDN, or \`lucide.createIcons();\` initialization.`
}

function buildGeminiContents(historyMessages: PrototypeChatMessage[], currentPrompt: string) {
  const recent = historyMessages
    .filter((m) => !m.id.startsWith("welcome-"))
    .slice(-10)
    .map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("model" as const),
      // Strip giant HTML blocks from prior chat turns so context stays focused on the latest live code in systemInstruction
      parts: [{ text: m.content.replace(/```html[\s\S]*?```/gi, "[Previous code revision applied]").trim() || m.content }],
    }))

  return [...recent, { role: "user" as const, parts: [{ text: currentPrompt }] }]
}

export async function POST(request: NextRequest) {
  try {
    let rawBody: V0ChatRequest
    try {
      rawBody = await request.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
    }

    // Basic action allowlist
    if (!rawBody?.action) {
      return NextResponse.json({ error: "action is required" }, { status: 400 })
    }

    const action: V0ChatRequest["action"] = rawBody.action
    const clientIp = getClientIp(request)
    const rlKey = `v0-chat:${clientIp}:${action}`
    const rl = rateLimit(rlKey, { windowMs: 60_000, max: action === "sendMessage" ? 30 : 10 })
    if (rl.limited) {
      return NextResponse.json({ error: "Rate limit exceeded", retryInMs: rl.resetIn }, { status: 429 })
    }

    // Reject over-limit messages before sanitization truncates them.
    if (["sendMessage", "createProject", "updateProject"].includes(action)) {
      const lengthGuard = guardTextInput({
        value: rawBody.message,
        fieldName: "message",
        maxLength: 5000,
        allowEmpty: true,
        detectInjection: false,
        rejectOverLimit: true,
      })
      if (!lengthGuard.ok) return NextResponse.json({ error: lengthGuard.error }, { status: 400 })
    }

    // Sanitize & detect injection on string fields
    const { data: body, issues } = sanitizeAndDetect(rawBody as any, ["message", "projectName", "prototypeId", "revisionId"])
    if (Object.values(issues).some((list) => list.some((i) => i.startsWith("injection:")))) {
      return NextResponse.json({ error: "Potential prompt injection detected", issues }, { status: 400 })
    }

    const { chatId, message, projectFiles, projectName, prototypeId, revisionId } = body

    // Guard message text for actions that require it
    if (["sendMessage", "createProject", "updateProject"].includes(action)) {
      const guarded = guardTextInput({ value: message, fieldName: "message", maxLength: 5000 })
      if (!guarded.ok) return NextResponse.json({ error: guarded.error }, { status: 400 })
      body.message = guarded.value
    }

    const now = new Date().toISOString()
    const supabase = getSupabaseAdmin()
    const targetId = prototypeId || chatId
    const prototype = supabase && targetId ? await loadPrototypeRecord(supabase, targetId) : null

    if (action === "getHistory") {
      let history: PrototypeHistoryState = { messages: [], revisions: [], currentRevisionId: null }
      if (supabase && prototype) {
        history = await loadPrototypeHistory(supabase, prototype)
      }

      const messages =
        history.messages.length > 0 ? history.messages : [buildWelcomeMessage(prototype, now)]

      return NextResponse.json({
        success: true,
        messages,
        revisions: summarizeRevisions(history.revisions),
        currentRevisionId: history.currentRevisionId,
        hasCodeContext: Boolean(prototype?.prototype_code),
        chat: {
          id: prototype?.id || chatId || "chat-session",
          title: prototype?.title || "Prototype Refinement",
          demoUrl: prototype?.v0_url || (prototype ? `/api/prototypes/preview/${prototype.id}` : undefined),
        },
      })
    }

    if (action === "clearChat") {
      if (supabase && prototype) {
        const history = await loadPrototypeHistory(supabase, prototype)
        history.messages = []
        await savePrototypeHistory(supabase, prototype.id, history)
      }
      return NextResponse.json({
        success: true,
        messages: [buildWelcomeMessage(prototype, now)],
      })
    }

    if (action === "revertVersion") {
      if (!revisionId) {
        return NextResponse.json({ error: "revisionId is required" }, { status: 400 })
      }
      if (!supabase || !prototype) {
        return NextResponse.json({ error: "Prototype not found" }, { status: 404 })
      }

      const history = await loadPrototypeHistory(supabase, prototype)
      const targetRevision = history.revisions.find((r) => r.id === revisionId)
      if (!targetRevision) {
        return NextResponse.json({ error: "Revision not found" }, { status: 404 })
      }

      const { previewUrl, error: updateError } = await updatePrototypeCode(
        supabase,
        prototype.id,
        targetRevision.code,
      )
      if (updateError) {
        return NextResponse.json({ error: `Failed to revert prototype: ${updateError}` }, { status: 500 })
      }

      const revertMsg: PrototypeChatMessage = {
        id: `msg-revert-${Date.now()}`,
        content: `Reverted **${prototype.title}** back to **v${targetRevision.version}** (${targetRevision.summary}).`,
        role: "assistant",
        createdAt: now,
        demoUrl: previewUrl,
        revisionId: targetRevision.id,
        version: targetRevision.version,
        codeUpdated: true,
      }

      history.currentRevisionId = targetRevision.id
      history.messages.push(revertMsg)
      await savePrototypeHistory(supabase, prototype.id, history)

      return NextResponse.json({
        success: true,
        prototypeCodeUpdated: true,
        newDemoUrl: previewUrl,
        revisions: summarizeRevisions(history.revisions),
        currentRevisionId: history.currentRevisionId,
        message: revertMsg,
        messages: history.messages,
        chat: {
          id: prototype.id,
          title: prototype.title,
          demoUrl: previewUrl,
        },
      })
    }

    if (action === "sendMessage" || action === "updateProject") {
      const prompt = body.message || message || ""
      console.log(`[Ask-Yve] Processing message (${prototype ? `prototype=${prototype.id}` : "general"}): "${prompt.substring(0, 80)}..."`)

      let history: PrototypeHistoryState = { messages: [], revisions: [], currentRevisionId: null }
      if (supabase && prototype) {
        history = await loadPrototypeHistory(supabase, prototype)
      }

      const systemInstruction = buildPrototypeSystemInstruction(prototype)
      const contents = buildGeminiContents(history.messages, prompt)

      const aiResponse = await generateWithFallback(contents, systemInstruction, {
        temperature: 0.5,
        maxOutputTokens: 8192,
      })

      const userMsg: PrototypeChatMessage = {
        id: `user-${Date.now()}`,
        content: prompt,
        role: "user",
        createdAt: now,
      }

      let botMsg: PrototypeChatMessage = {
        id: `msg-${Date.now() + 1}`,
        content: aiResponse,
        role: "assistant",
        createdAt: new Date().toISOString(),
      }

      let newDemoUrl: string | undefined
      let prototypeCodeUpdated = false

      if (supabase && prototype) {
        const { html: updatedHtml, explanation } = extractUpdatedHtmlFromResponse(aiResponse)

        if (updatedHtml) {
          const { previewUrl, error: updateError } = await updatePrototypeCode(
            supabase,
            prototype.id,
            updatedHtml,
          )

          if (!updateError) {
            const nextVersion =
              history.revisions.reduce((max, rev) => Math.max(max, rev.version), 0) + 1
            const revId = `rev-${nextVersion}-${Date.now()}`
            const summary = prompt.length > 72 ? `${prompt.slice(0, 69)}...` : prompt

            history.revisions.push({
              id: revId,
              version: nextVersion,
              summary,
              prompt,
              createdAt: new Date().toISOString(),
              code: updatedHtml,
            })
            history.currentRevisionId = revId
            newDemoUrl = previewUrl
            prototypeCodeUpdated = true

            const cleanSummary =
              explanation || `Updated **${prototype.title}** and saved as **v${nextVersion}**.`
            botMsg = {
              id: `msg-${Date.now() + 1}`,
              content: `${cleanSummary}\n\n\`\`\`html\n${updatedHtml}\n\`\`\``,
              role: "assistant",
              createdAt: new Date().toISOString(),
              demoUrl: previewUrl,
              revisionId: revId,
              version: nextVersion,
              codeUpdated: true,
            }
          }
        }

        history.messages.push(userMsg, botMsg)
        await savePrototypeHistory(supabase, prototype.id, history)
      }

      return NextResponse.json({
        success: true,
        prototypeCodeUpdated,
        newDemoUrl,
        revisions: summarizeRevisions(history.revisions),
        currentRevisionId: history.currentRevisionId,
        message: botMsg,
        chat: {
          id: prototype?.id || chatId || `chat-${Date.now()}`,
          title: prototype?.title || "Prototype Refinement",
          demoUrl: newDemoUrl || prototype?.v0_url,
        },
      })
    }

    if (action === "createProject") {
      return NextResponse.json({
        success: true,
        chatId: prototype?.id || chatId || `proj-${Date.now()}`,
        message: {
          id: `msg-${Date.now()}`,
          content: `Prototype context connected (${projectName || prototype?.title || "Prototype"}). Ask a question or describe changes to update the live prototype.`,
          role: "assistant",
          createdAt: now,
        },
      })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (error: any) {
    console.error("[Ask-Yve] Error:", error)
    return NextResponse.json(
      { error: error?.message || "Internal server error" },
      { status: 500 }
    )
  }
}
