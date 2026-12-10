const SHELL_CACHE = "thryve-shell-v1"
const API_CACHE = "thryve-offline-v1"
const CDN_CACHE = "thryve-cdn-v1"

const ALLOWED_CDN_HOSTS = new Set([
  "cdn.tailwindcss.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
])

const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/icon.svg",
  "/icon-192x192.png",
  "/icon-512x512.png",
  "/apple-touch-icon.png",
]

const OFFLINE_CACHEABLE_API_PREFIXES = [
  "/api/prototypes/generate",
  "/api/prototypes/preview/",
  "/api/utilities",
  "/api/ai-chat/history",
  "/api/workspaces",
  "/api/news",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(url, { cache: "no-store" })
              .then((res) => (res && res.ok ? cache.put(url, res) : null))
              .catch(() => null),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  const allowed = new Set([SHELL_CACHE, API_CACHE, CDN_CACHE])
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !allowed.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function isDevHmrRequest(pathname) {
  return (
    pathname.startsWith("/_next/webpack-hmr") ||
    pathname.includes("hot-update") ||
    pathname.startsWith("/__nextjs")
  )
}

function isCacheableOfflineApi(pathname) {
  return OFFLINE_CACHEABLE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/samples/") ||
    pathname === "/manifest.json" ||
    pathname === "/icon.svg" ||
    pathname === "/icon-192x192.png" ||
    pathname === "/icon-512x512.png" ||
    pathname === "/apple-touch-icon.png"
  )
}

function offlineJsonResponse(message) {
  return new Response(
    JSON.stringify({
      offline: true,
      error: message || "You are offline and this resource has not been cached yet.",
    }),
    {
      status: 503,
      headers: {
        "Content-Type": "application/json",
        "X-Thryve-Offline": "1",
      },
    },
  )
}

async function networkFirstWithCache(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName)
  try {
    const response = await fetch(request)
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => null)
    }
    return response
  } catch {
    const cached = await cache.match(request)
    if (cached) return cached
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl)
      if (fallback) return fallback
    }
    return null
  }
}

async function prepareCacheableResponse(response) {
  if (!response) return response
  // Safari iOS rejects service worker responses with redirected=true on subresources
  if (response.type !== "opaque" && response.redirected) {
    const body = await response.clone().arrayBuffer()
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
  return response
}

async function handleCdnRequest(request) {
  const cache = await caches.open(CDN_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached

  try {
    const response = await fetch(request)
    if (response && (response.ok || response.type === "opaque")) {
      const cacheable = await prepareCacheableResponse(response)
      cache.put(request, cacheable.clone()).catch(() => null)
      return cacheable
    }
    return response
  } catch {
    return (await cache.match(request.url)) || Response.error()
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return

  const url = new URL(request.url)

  // Allowlisted external CDN libraries used by interactive dashboards & prototypes
  if (url.origin !== self.location.origin) {
    if (ALLOWED_CDN_HOSTS.has(url.hostname)) {
      event.respondWith(handleCdnRequest(request))
    }
    return
  }

  if (isDevHmrRequest(url.pathname)) return

  // 1. Read-only offline-capable API endpoints (built prototypes, dashboards, chat history, workspaces, news)
  if (isCacheableOfflineApi(url.pathname)) {
    event.respondWith(
      networkFirstWithCache(request, API_CACHE).then(
        (res) =>
          res ||
          offlineJsonResponse("You are offline. Reconnect to load items not cached on this device."),
      ),
    )
    return
  }

  // 2. Non-cacheable API routes -> pass through, clean 503 JSON if offline
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request).catch(() => offlineJsonResponse("You are offline. This action requires an internet connection.")),
    )
    return
  }

  // 3. App shell & page navigations -> network first, fallback to cached "/"
  if (request.mode === "navigate") {
    event.respondWith(
      networkFirstWithCache(request, SHELL_CACHE, "/").then(
        (res) =>
          res ||
          new Response("<!doctype html><html><body><h2>Thryve is offline</h2><p>Please reopen once connected.</p></body></html>", {
            status: 503,
            headers: { "Content-Type": "text/html" },
          }),
      ),
    )
    return
  }

  // 4. Next.js compiled chunks -> Network-first so dev HMR and prod updates stay fresh, offline fallback stays intact
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      networkFirstWithCache(request, SHELL_CACHE).then((res) => res || Response.error()),
    )
    return
  }

  // 5. Static icons, mascot SVGs, sample CSVs -> Stale-While-Revalidate
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone()).catch(() => null)
            return res
          })
          .catch(() => null)
        return cached || (await networkPromise) || Response.error()
      }),
    )
  }
})
