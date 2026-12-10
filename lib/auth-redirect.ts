const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"])
const ALLOWED_PRODUCTION_ORIGINS = new Set(["https://thryve-datawave.vercel.app"])

function isAllowedOrigin(origin: string, requestHost?: string | null): boolean {
  try {
    const parsed = new URL(origin)
    if (ALLOWED_LOCAL_HOSTS.has(parsed.hostname) && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
      return true
    }
    if (ALLOWED_PRODUCTION_ORIGINS.has(parsed.origin)) {
      return true
    }
    if (parsed.protocol === "https:" && parsed.hostname.endsWith(".vercel.app")) {
      return true
    }
    if (requestHost && parsed.host === requestHost && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
      return true
    }
  } catch {
    return false
  }
  return false
}

function normalizeOrigin(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null
  try {
    const url = new URL(raw.trim())
    return url.origin
  } catch {
    return null
  }
}

/** Resolve a safe auth verification redirect URL matching the active deployment (Vercel or localhost). */
export function resolveAuthRedirectUrl(request: Request, requestedRedirect?: string): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
  const hostHeader = forwardedHost || request.headers.get("host")?.split(",")[0]?.trim() || null
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()

  const candidates: (string | null)[] = [
    normalizeOrigin(requestedRedirect),
    normalizeOrigin(request.headers.get("origin")),
  ]

  if (hostHeader) {
    const proto = forwardedProto || (hostHeader.startsWith("localhost") || hostHeader.startsWith("127.0.0.1") ? "http" : "https")
    candidates.push(normalizeOrigin(`${proto}://${hostHeader}`))
  }

  candidates.push(normalizeOrigin(request.url))

  if (process.env.NEXT_PUBLIC_SITE_URL) {
    candidates.push(normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL))
  }
  if (process.env.VERCEL_URL) {
    candidates.push(normalizeOrigin(`https://${process.env.VERCEL_URL}`))
  }

  for (const candidate of candidates) {
    if (candidate && isAllowedOrigin(candidate, hostHeader)) {
      return `${candidate}/`
    }
  }

  return "http://localhost:3000/"
}
