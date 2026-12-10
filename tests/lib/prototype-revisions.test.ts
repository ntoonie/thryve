import { describe, expect, it } from "vitest"
import { extractUpdatedHtmlFromResponse, summarizeRevisions, summarizeThreads } from "@/lib/prototype-revisions"

describe("extractUpdatedHtmlFromResponse", () => {
  it("returns null html when the response is plain conversation", () => {
    const res = extractUpdatedHtmlFromResponse("This prototype uses a card layout with Tailwind and Lucide icons.")
    expect(res.html).toBeNull()
    expect(res.explanation).toContain("card layout")
  })

  it("extracts a complete fenced html block and separates the explanation", () => {
    const reply = [
      "Updated the header color to emerald and added a dark toggle.",
      "",
      "```html",
      "<!DOCTYPE html>",
      "<html><body><h1>Hello</h1></body></html>",
      "```",
    ].join("\n")

    const res = extractUpdatedHtmlFromResponse(reply)
    expect(res.explanation).toBe("Updated the header color to emerald and added a dark toggle.")
    expect(res.html).toBe("<!DOCTYPE html>\n<html><body><h1>Hello</h1></body></html>")
  })

  it("ignores incomplete html fences that lack closing html tag", () => {
    const reply = "Here is a snippet:\n```html\n<div class='card'>Hi</div>\n```"
    const res = extractUpdatedHtmlFromResponse(reply)
    expect(res.html).toBeNull()
  })

  it("extracts raw unfenced HTML documents", () => {
    const reply = "Done.\n<!DOCTYPE html><html><body><p>Updated</p></body></html>"
    const res = extractUpdatedHtmlFromResponse(reply)
    expect(res.html).toBe("<!DOCTYPE html><html><body><p>Updated</p></body></html>")
    expect(res.explanation).toBe("Done.")
  })
})

describe("summarizeRevisions", () => {
  it("sorts revisions newest-first and strips raw HTML code", () => {
    const out = summarizeRevisions([
      { id: "r1", version: 1, summary: "Initial", createdAt: "2026-01-01T00:00:00Z", code: "<html>1</html>" },
      { id: "r2", version: 2, summary: "Dark mode", createdAt: "2026-01-01T01:00:00Z", code: "<html>2</html>" },
    ])

    expect(out).toEqual([
      { id: "r2", version: 2, summary: "Dark mode", prompt: undefined, createdAt: "2026-01-01T01:00:00Z" },
      { id: "r1", version: 1, summary: "Initial", prompt: undefined, createdAt: "2026-01-01T00:00:00Z" },
    ])
    expect((out[0] as any).code).toBeUndefined()
  })
})

describe("summarizeThreads", () => {
  it("sorts chat threads newest-first and strips full messages", () => {
    const out = summarizeThreads([
      {
        id: "t1",
        title: "Older",
        lastMessage: "hi",
        updatedAt: "2026-01-01T00:00:00Z",
        messageCount: 2,
        messages: [{ id: "m1", content: "hi", role: "user", createdAt: "2026-01-01T00:00:00Z" }],
      },
      {
        id: "t2",
        title: "Newer",
        lastMessage: "done",
        updatedAt: "2026-01-02T00:00:00Z",
        messageCount: 4,
        messages: [],
      },
    ])

    expect(out.map((t) => t.id)).toEqual(["t2", "t1"])
    expect((out[0] as any).messages).toBeUndefined()
  })
})
