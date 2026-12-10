import { GoogleGenerativeAI } from "@google/generative-ai"

// Known overloaded/stalled aliases that hang before failing; demoted or skipped
const STALLED_ENV_ALIASES = new Set(["gemini-flash-latest", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"])
const ENV_MODEL = process.env.GEMINI_MODEL

// Active Gemini models ordered by measured latency & reliability
export const DEFAULT_GEMINI_MODEL =
  ENV_MODEL && !STALLED_ENV_ALIASES.has(ENV_MODEL) ? ENV_MODEL : "gemini-3.5-flash-lite"

export const ACTIVE_GEMINI_MODELS = [
  DEFAULT_GEMINI_MODEL,
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-3.7-flash",
  "gemini-flash-latest",
]

// Short in-memory cooldown for failing/timed-out models and quota-limited keys
const MODEL_COOLDOWN_MS = 120_000
const KEY_QUOTA_COOLDOWN_MS = 300_000
const unhealthyUntil = new Map<string, number>()
const keyQuotaUntil = new Map<string, number>()

function isModelInCooldown(modelName: string): boolean {
  if (process.env.VITEST) return false
  const until = unhealthyUntil.get(modelName)
  if (!until) return false
  if (Date.now() > until) {
    unhealthyUntil.delete(modelName)
    return false
  }
  return true
}

export function markModelUnhealthy(modelName: string): void {
  if (process.env.VITEST) return
  unhealthyUntil.set(modelName, Date.now() + MODEL_COOLDOWN_MS)
}

export function isQuotaOrAuthError(err: unknown): boolean {
  if (!err) return false
  const anyErr = err as any
  if (anyErr?.status === 429 || anyErr?.status === 401 || anyErr?.status === 403) return true
  const msg = anyErr?.message ? String(anyErr.message) : String(err)
  return /\b(?:429|401|403)\b|too many requests|quota|resource_exhausted|exceeded your current quota|api key not valid|api_key_invalid/i.test(
    msg,
  )
}

export function markKeyQuotaExceeded(apiKey: string): void {
  if (!apiKey || process.env.VITEST) return
  keyQuotaUntil.set(apiKey, Date.now() + KEY_QUOTA_COOLDOWN_MS)
}

function isKeyInCooldown(apiKey: string): boolean {
  if (process.env.VITEST) return false
  const until = keyQuotaUntil.get(apiKey)
  if (!until) return false
  if (Date.now() > until) {
    keyQuotaUntil.delete(apiKey)
    return false
  }
  return true
}

/**
 * Collects configured Gemini API keys from GEMINI_API_KEYS (comma/whitespace-separated)
 * and GEMINI_API_KEY / GEMINI_API_KEY_1..5 / GEMINI_BACKUP_API_KEY, ordered with healthy keys first.
 */
export function getGeminiApiKeys(): string[] {
  const candidates: string[] = []
  const multi = process.env.GEMINI_API_KEYS
  if (multi) {
    multi
      .split(/[\s,;]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .forEach((k) => candidates.push(k))
  }
  const singleEnvNames = [
    "GEMINI_API_KEY",
    "GEMINI_API_KEY_1",
    "GEMINI_API_KEY_2",
    "GEMINI_API_KEY_3",
    "GEMINI_API_KEY_4",
    "GEMINI_API_KEY_5",
    "GEMINI_BACKUP_API_KEY",
  ]
  for (const name of singleEnvNames) {
    const val = process.env[name]?.trim()
    if (val) candidates.push(val)
  }
  return Array.from(new Set(candidates))
}

export function getHealthyGeminiApiKeys(): string[] {
  const all = getGeminiApiKeys()
  const healthy = all.filter((k) => !isKeyInCooldown(k))
  return healthy.length > 0 ? healthy : all
}

/**
 * Returns deduplicated candidate models in priority order, optionally putting a healthy preferred model first.
 */
export function getCandidateModels(preferredModel?: string): string[] {
  const validPreferred = preferredModel && !STALLED_ENV_ALIASES.has(preferredModel) ? preferredModel : undefined
  const base = Array.from(new Set((validPreferred ? [validPreferred, ...ACTIVE_GEMINI_MODELS] : ACTIVE_GEMINI_MODELS).filter(Boolean)))
  const healthy = base.filter((m) => !isModelInCooldown(m))
  return healthy.length > 0 ? healthy : base
}

export function getGeminiClient(explicitApiKey?: string): GoogleGenerativeAI {
  const apiKey = explicitApiKey || getHealthyGeminiApiKeys()[0]
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is missing. Please add it to your .env.local file.")
  }
  return new GoogleGenerativeAI(apiKey)
}

/**
 * Call Gemini with automatic API key rotation (on 429/quota) and model fallback across active models
 */
export async function generateWithFallback(
  prompt: string | any[],
  systemInstruction?: string,
  config: {
    temperature?: number
    maxOutputTokens?: number
    topP?: number
    responseMimeType?: string
    preferredModel?: string
    timeoutMs?: number
  } = {}
): Promise<string> {
  const keysToTry = getHealthyGeminiApiKeys()
  if (keysToTry.length === 0) {
    throw new Error("GEMINI_API_KEY environment variable is missing. Please add it to your .env.local file.")
  }
  // Unique models to try in priority order
  const modelsToTry = getCandidateModels(config.preferredModel)
  const timeoutMs = config.timeoutMs ?? ((config.maxOutputTokens ?? 16384) > 4096 ? 25_000 : 15_000)

  let lastError: any = null

  for (let keyIdx = 0; keyIdx < keysToTry.length; keyIdx++) {
    const apiKey = keysToTry[keyIdx]
    const genAI = getGeminiClient(apiKey)

    for (const modelName of modelsToTry) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction: systemInstruction || undefined,
          generationConfig: {
            temperature: config.temperature ?? 0.7,
            maxOutputTokens: config.maxOutputTokens ?? 16384,
            topP: config.topP ?? 0.9,
            responseMimeType: config.responseMimeType,
          },
        })

        const contents = Array.isArray(prompt) ? prompt : [{ role: "user", parts: [{ text: prompt }] }]
        const generatePromise = model.generateContent({ contents })
        const result = process.env.VITEST
          ? await generatePromise
          : await Promise.race([
              generatePromise,
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Gemini model ${modelName} timed out after ${timeoutMs}ms`)), timeoutMs)
              ),
            ])
        const response = await result.response
        const text = response.text()
        if (text) return text
      } catch (err: any) {
        lastError = err
        if (isQuotaOrAuthError(err)) {
          markKeyQuotaExceeded(apiKey)
          if (keyIdx < keysToTry.length - 1) {
            console.warn(`[Gemini] API key #${keyIdx + 1} hit quota/auth limit on ${modelName}; rotating key...`)
            break
          }
        }
        markModelUnhealthy(modelName)
        console.warn(`[Gemini] Attempt with model ${modelName} (key #${keyIdx + 1}) failed:`, err?.message || err)
      }
    }
  }

  throw lastError || new Error("Failed to generate content with any Gemini model")
}

/**
 * Google Search Grounding via Gemini REST API
 * Automatically rotates API keys on quota limits and falls back to ungrounded generation if search grounding fails
 */
export async function searchWithGoogleGrounding(
  prompt: string,
  systemInstruction?: string
): Promise<{ text: string; searchQueries?: string[]; sources?: { title: string; url: string }[] }> {
  const keysToTry = getHealthyGeminiApiKeys()
  if (keysToTry.length === 0) throw new Error("GEMINI_API_KEY is required for search grounding")

  const modelsToTry = getCandidateModels()

  for (let keyIdx = 0; keyIdx < keysToTry.length; keyIdx++) {
    const apiKey = keysToTry[keyIdx]
    for (const model of modelsToTry) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`

        const payload: any = {
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          tools: [
            {
              googleSearch: {}, // Native Google Search Grounding tool
            },
          ],
        }

        if (systemInstruction) {
          payload.systemInstruction = {
            parts: [{ text: systemInstruction }],
          }
        }

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })

        if (!res.ok) {
          const errorText = await res.text()
          console.warn(`[Gemini Search Grounding] Model ${model} (key #${keyIdx + 1}) returned ${res.status}: ${errorText.substring(0, 150)}`)
          if (res.status === 429 || res.status === 401 || res.status === 403) {
            markKeyQuotaExceeded(apiKey)
            break
          }
          continue
        }

        const data = await res.json()
        const candidate = data.candidates?.[0]
        const text = candidate?.content?.parts?.[0]?.text || ""

        // Extract search grounding metadata
        const groundingMetadata = candidate?.groundingMetadata || {}
        const searchQueries = groundingMetadata.webSearchQueries || []
        const sources: { title: string; url: string }[] = []

        if (groundingMetadata.groundingChunks) {
          for (const chunk of groundingMetadata.groundingChunks) {
            if (chunk.web?.uri) {
              sources.push({
                title: chunk.web.title || "Source",
                url: chunk.web.uri,
              })
            }
          }
        }

        if (text) {
          return { text, searchQueries, sources }
        }
      } catch (err: any) {
        console.warn(`[Gemini Search Grounding] Error on ${model} (key #${keyIdx + 1}):`, err?.message || err)
      }
    }
  }

  // Graceful fallback to direct generation if search grounding quota is exceeded
  console.log(`[Gemini Search Grounding] Falling back to standard generative completion...`)
  const fallbackText = await generateWithFallback(prompt, systemInstruction)
  return { text: fallbackText, sources: [] }
}

/**
 * Generates a complete, interactive, mobile-first single-file HTML/Tailwind web app prototype
 */
export async function generateInteractivePrototypeUI(params: {
  prompt: string
  title: string
  description?: string
  category?: string
}): Promise<string> {
  const { prompt, title, description = "", category = "Fintech" } = params

  const systemPrompt = `You are an elite principal UI/UX frontend engineer creating an interactive, self-contained, production-grade prototype for "Thryve", an autonomous agentic AI product prototyping and data analysis platform.

CRITICAL SPECIFICATIONS:
1. OUTPUT: Output ONLY valid, raw, complete HTML code starting with <!DOCTYPE html> and ending with </html>. Do NOT wrap in markdown fences (\`\`\`html).
2. STYLING & ICONS:
   - Include Tailwind CSS via CDN: <script src="https://cdn.tailwindcss.com"></script>
   - Include Lucide Icons via CDN: <script src="https://unpkg.com/lucide@latest"></script>
   - Font: Inter or Poppins via Google Fonts (<link rel="preconnect" href="https://fonts.googleapis.com">...)
   - Theme Colors: Incorporate a modern, premium design aesthetic (rich indigo, violet, or emerald accents, sleek slate/neutral cards, subtle glassmorphism, clean borders).
3. INTERACTIVITY:
   - Provide genuine JavaScript click handlers, state management, and realistic mock user flows.
   - Tabs must switch views.
   - Buttons must trigger modals, submit mock actions, or update live metrics and charts.
   - Include functional cards, live filters, and meaningful data visualization.
4. USER EXPERIENCE:
   - Modern, responsive application shell (mobile-friendly with clean desktop adaptation).
   - Sleek navigation bar or sidebar.
   - Professional micro-interactions, smooth hover transitions, and badge indicators.
   - NO empty placeholder images or broken external links. Use inline SVG, Lucide icons, or CSS gradients for avatars and visuals.
   - Automatically call \`lucide.createIcons();\` in script initialization.`

  const userPrompt = `Build an interactive prototype for:
Title: ${title}
Category: ${category}
Description: ${description}
Detailed Feature Prompt:
${prompt}

Ensure all views, tabs, modal actions, and interactive widgets are fully coded and functional.`

  let generatedHtml = await generateWithFallback(userPrompt, systemPrompt, {
    temperature: 0.7,
    maxOutputTokens: 16384,
    timeoutMs: 25_000,
  })

  // Strip code fences if the model included them
  generatedHtml = generatedHtml
    .replace(/^```html\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()

  return generatedHtml
}

/**
 * Generates an interactive, self-contained business analytics dashboard from CSV data
 */
export async function generateInteractiveDashboardUI(params: {
  csvSample: string
  fileName: string
}): Promise<{ html: string; chartsCount: number; summary: string }> {
  const { csvSample, fileName } = params

  const systemPrompt = `You are a Principal Data Scientist and Frontend Engineer specializing in high-impact executive dashboards.
Your task is to analyze the provided CSV dataset and generate an interactive, self-contained HTML dashboard with metrics, interactive Chart.js charts, and business intelligence insights.

CRITICAL SPECIFICATIONS:
1. OUTPUT: Return ONLY valid HTML starting with <!DOCTYPE html> and ending with </html>. Do not wrap in markdown fences.
2. LIBRARIES:
   - Include Tailwind CSS: <script src="https://cdn.tailwindcss.com"></script>
   - Include Chart.js: <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
   - Include Lucide Icons: <script src="https://unpkg.com/lucide@latest"></script>
3. CONTENT:
   - Top Header with dataset name, last updated timestamp, and export button.
   - KPI Summary Cards: 4 key metric cards (e.g. Total Volume, Average Value, Growth Rate, Active Segment) with % change badges.
   - 3 to 4 Interactive Charts: Rendered with Chart.js (e.g. Bar chart for categories, Line chart for trends, Doughnut chart for breakdown).
   - Data Table: Preview of the top 6-8 sample rows with styled Tailwind table.
   - AI Insights Panel: 3 concise bullet findings and strategic business recommendations.
4. DATA EFFICIENCY & SCRIPT INTEGRITY (CRITICAL TO AVOID TRUNCATION):
   - DO NOT write huge hand-coded HTML <tr> table blocks or raw full-CSV arrays.
   - Store at most 6 compact sample row objects in a small JS array \`const sampleRows = [...]\` and render the preview table dynamically in JS.
   - Pre-aggregate chart labels (max 5-8 items) and numeric totals directly inside each Chart.js dataset config.
   - Keep HTML/CSS concise using Tailwind classes only; avoid verbose inline SVG/CSS bloat.
   - YOU MUST ALWAYS cleanly close all script tags and HTML tags: </script></body></html>. Never leave unfinished code.
5. BRANDING: Dark executive theme (slate-900 / zinc-900 background) with clean typography and rounded cards.`

  const userPrompt = `Dataset File: ${fileName}
Data Sample (Headers & Rows):
${csvSample}

Generate a complete, concise, fully-functioning executive dashboard with 4 Chart.js charts. Ensure all charts are instantiated via \`new Chart(...)\` and the HTML closes cleanly with </html>.`

  let generatedHtml = await generateWithFallback(userPrompt, systemPrompt, {
    temperature: 0.4,
    maxOutputTokens: 32768,
  })

  generatedHtml = generatedHtml
    .replace(/^```html\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()

  // Validate that the generated HTML is complete and valid
  const isComplete =
    generatedHtml.includes("</html>") &&
    generatedHtml.includes("</script>") &&
    generatedHtml.includes("new Chart")

  if (!isComplete) {
    throw new Error(
      `Gemini dashboard output was truncated or incomplete (includes </html>: ${generatedHtml.includes("</html>")}, includes new Chart: ${generatedHtml.includes("new Chart")})`
    )
  }

  return {
    html: generatedHtml,
    chartsCount: 4,
    summary: `Executive Dashboard generated for ${fileName}`,
  }
}
