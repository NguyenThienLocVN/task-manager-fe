export type TaskExcelRow = {
  title: string;
  priority: string;
  important: string;
  confidential: string;
  responsible: string;
  department: string;
  dueDate: string;
  deadline: string;
  status: string;
  sourceFileUrl: string;
};

export function taskExcelFileName(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `danh-sach-cong-viec-${day}${month}${date.getFullYear()}.xlsx`;
}

export function taskSourceFileUrl(
  task: { id: string; documentId: string; sourceFile: { name: string } | null },
): string {
  const path = task.documentId
    ? `/api/documents/${encodeURIComponent(task.documentId)}/source-file`
    : task.sourceFile
      ? `/api/tasks/${encodeURIComponent(task.id)}/source-file`
      : "";
  return path ? new URL(path, "https://qlcv.aiphuongtankhai.vn").href : "";
}

export async function createTaskExcel(rows: TaskExcelRow[]) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Danh sách công việc", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "STT", key: "number", width: 8 },
    { header: "Công việc", key: "title", width: 45 },
    { header: "Ưu tiên", key: "priority", width: 15 },
    { header: "Quan trọng", key: "important", width: 15 },
    { header: "Bảo mật", key: "confidential", width: 15 },
    { header: "Người phụ trách", key: "responsible", width: 25 },
    { header: "Phòng ban", key: "department", width: 25 },
    { header: "Hạn xử lý", key: "dueDate", width: 16 },
    { header: "Tình trạng hạn", key: "deadline", width: 20 },
    { header: "Trạng thái", key: "status", width: 20 },
    { header: "Tệp văn bản nguồn", key: "sourceFileUrl", width: 25 },
  ];
  rows.forEach((row, index) => {
    const sheetRow = sheet.addRow({ ...row, number: index + 1 });
    if (row.sourceFileUrl) {
      const cell = sheetRow.getCell("sourceFileUrl");
      cell.value = { text: "Xem tệp", hyperlink: row.sourceFileUrl };
      cell.font = { color: { argb: "FF1D4ED8" }, underline: true };
    }
  });
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = "A1:K1";
  sheet.getColumn("title").alignment = { vertical: "top", wrapText: true };
  return workbook.xlsx.writeBuffer();
}
