"use client"

import { useEffect, useRef, useState } from "react"
import { WifiOff } from "lucide-react"
import { toast } from "sonner"

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator === "undefined") return true
    return navigator.onLine !== false
  })

  useEffect(() => {
    const syncStatus = () => setIsOnline(navigator.onLine !== false)
    window.addEventListener("online", syncStatus)
    window.addEventListener("offline", syncStatus)
    syncStatus()
    return () => {
      window.removeEventListener("online", syncStatus)
      window.removeEventListener("offline", syncStatus)
    }
  }, [])

  return isOnline
}

export function PwaProvider() {
  const isOnline = useOnlineStatus()
  const wasOfflineRef = useRef(false)

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        registration.update().catch(() => null)
      })
      .catch((err) => {
        console.warn("[PWA] Service worker registration failed:", err)
      })
  }, [])

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false
      toast.success("Back online")
    }
  }, [isOnline])

  if (isOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-40 w-full bg-[#7A1216] text-white text-xs font-medium px-3 py-1.5 flex items-center justify-center gap-2 safe-area-top"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — viewing cached prototypes, dashboards &amp; chats</span>
    </div>
  )
}
