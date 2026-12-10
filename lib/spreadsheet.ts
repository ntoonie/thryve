import * as XLSX from "xlsx"

const EXCEL_EXT_RE = /\.(xlsx|xls)$/i

/** Convert a binary Excel (.xlsx/.xls) buffer into clean CSV from its first non-empty worksheet. */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer | Uint8Array, fileName = "sheet.xlsx"): string {
  const workbook = XLSX.read(buffer, { type: buffer instanceof Uint8Array ? "array" : "array" })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    throw new Error(`"${fileName}" does not contain any worksheets.`)
  }

  const sheet = workbook.Sheets[firstSheetName]
  const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim()
  if (!csv) {
    throw new Error(`Worksheet "${firstSheetName}" in "${fileName}" is empty.`)
  }

  return csv
}

/** Read an uploaded CSV, TSV, XLS, or XLSX browser File into UTF-8 CSV text. */
export async function readSpreadsheetFileAsCsv(file: File): Promise<string> {
  if (EXCEL_EXT_RE.test(file.name)) {
    const buffer = await file.arrayBuffer()
    return parseSpreadsheetBuffer(buffer, file.name)
  }

  const text = await file.text()
  if (!text.trim()) {
    throw new Error(`"${file.name}" is empty.`)
  }
  return text
}
