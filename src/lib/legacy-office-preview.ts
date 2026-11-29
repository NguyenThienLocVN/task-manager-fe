import type { Cell } from "xls-reader";

export const MAX_ROWS = 500;
export const MAX_COLUMNS = 100;

export type LegacyPreview =
  | { type: "word"; html: string; warnings: string[] }
  | { type: "excel"; sheets: { name: string; rows: { text: string; style: Record<string, never> }[][]; truncated: boolean }[]; legacy: true };

function cellText(cell: Cell): string {
  if (cell === null) return "";
  if (cell instanceof Date) return cell.toISOString().replace("T00:00:00.000Z", "").replace("T", " ").replace(".000Z", " UTC");
  return String(cell);
}

export async function readLegacyOffice(data: ArrayBuffer, kind: "doc" | "xls"): Promise<LegacyPreview> {
  if (kind === "doc") {
    const { parseMsDoc, renderMsDoc } = await import("@file-viewer/doc");
    const rendered = renderMsDoc(parseMsDoc(data));
    return { type: "word", html: rendered.html, warnings: ["Định dạng DOC có thể hiển thị khác tệp gốc."] };
  }

  const { readXls } = await import("xls-reader");
  const workbook = readXls(data);
  return {
    type: "excel",
    legacy: true,
    sheets: workbook.sheets.map((sheet) => ({
      name: sheet.name,
      rows: sheet.rows.slice(0, MAX_ROWS).map((row) =>
        row.slice(0, MAX_COLUMNS).map((cell) => ({ text: cellText(cell), style: {} })),
      ),
      truncated: sheet.rows.length > MAX_ROWS || sheet.rows.some((row) => row.length > MAX_COLUMNS),
    })),
  };
}
