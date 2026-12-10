import { describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { resolveAuthRedirectUrl } from "@/lib/auth-redirect"

describe("resolveAuthRedirectUrl", () => {
  it("uses the deployed Vercel production domain when accessed from Vercel", () => {
    const req = new NextRequest("https://thryve-datawave.vercel.app/api/auth/register", {
      headers: {
        "x-forwarded-host": "thryve-datawave.vercel.app",
        "x-forwarded-proto": "https",
      },
    })

    expect(resolveAuthRedirectUrl(req)).toBe("https://thryve-datawave.vercel.app/")
  })

  it("uses localhost:3000 when accessed locally", () => {
    const req = new NextRequest("http://localhost:3000/api/auth/register", {
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
    })

    expect(resolveAuthRedirectUrl(req, "http://localhost:3000")).toBe("http://localhost:3000/")
  })

  it("rejects untrusted third-party redirectTo origins and falls back safely", () => {
    const req = new NextRequest("https://thryve-datawave.vercel.app/api/auth/register", {
      headers: { host: "thryve-datawave.vercel.app" },
    })

    expect(resolveAuthRedirectUrl(req, "https://evil-phishing.example.com")).toBe(
      "https://thryve-datawave.vercel.app/",
    )
  })
})
