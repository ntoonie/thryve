import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"
import { parseSpreadsheetBuffer } from "@/lib/spreadsheet"

describe("parseSpreadsheetBuffer", () => {
  it("parses an XLSX binary workbook into CSV rows", () => {
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([
      ["Product", "MRR", "Region"],
      ["Core API", 12500, "US"],
      ["Agent Hub", 8400, "EU"],
    ])
    XLSX.utils.book_append_sheet(wb, ws, "Metrics")

    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
    const csv = parseSpreadsheetBuffer(buf, "metrics.xlsx")

    expect(csv).toContain("Product,MRR,Region")
    expect(csv).toContain("Core API,12500,US")
    expect(csv).toContain("Agent Hub,8400,EU")
  })

  it("throws an explicit error for an empty worksheet", () => {
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([])
    XLSX.utils.book_append_sheet(wb, ws, "EmptySheet")

    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
    expect(() => parseSpreadsheetBuffer(buf, "empty.xlsx")).toThrow(/empty/i)
  })
})
