import { readSpreadsheetFileAsCsv } from "@/lib/spreadsheet"

const TEXT_EXT_RE = /\.(csv|tsv|txt|md|json|html?|css|jsx?|tsx?|py|sql|xml|ya?ml|log)$/i
const EXCEL_EXT_RE = /\.(xlsx|xls)$/i
const MAX_FILES_PER_MESSAGE = 3
const MAX_CHARS_PER_FILE = 6000

/** Read selected text/data/spreadsheet attachments into a bounded prompt appendix so chat APIs can inspect them. */
export async function formatAttachedFilesContext(files: File[]): Promise<string> {
  if (!files || files.length === 0) return ""

  const sections: string[] = []
  for (const file of files.slice(0, MAX_FILES_PER_MESSAGE)) {
    if (EXCEL_EXT_RE.test(file.name)) {
      try {
        const csv = await readSpreadsheetFileAsCsv(file)
        const truncated = csv.length > MAX_CHARS_PER_FILE ? `${csv.slice(0, MAX_CHARS_PER_FILE)}\n... [truncated]` : csv
        sections.push(`--- Attached Spreadsheet (${file.name} as CSV) ---\n${truncated}\n--- End of ${file.name} ---`)
      } catch {
        sections.push(`[Attached spreadsheet (unreadable): ${file.name}]`)
      }
      continue
    }

    const isTextLike =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/csv" ||
      TEXT_EXT_RE.test(file.name)

    if (!isTextLike) {
      sections.push(
        `[Attached binary document: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB) — raw binary contents cannot be read inline; rely on user instructions rather than guessing document contents]`,
      )
      continue
    }

    try {
      const raw = await file.text()
      const truncated = raw.length > MAX_CHARS_PER_FILE ? `${raw.slice(0, MAX_CHARS_PER_FILE)}\n... [truncated]` : raw
      sections.push(`--- Attached File: ${file.name} ---\n${truncated}\n--- End of ${file.name} ---`)
    } catch {
      sections.push(`[Attached file (unreadable): ${file.name}]`)
    }
  }

  return sections.length > 0 ? `\n\n${sections.join("\n\n")}` : ""
}
