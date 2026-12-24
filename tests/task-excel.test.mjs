import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { createTaskExcel, taskExcelFileName, taskSourceFileUrl } from "../src/lib/task-excel.ts";

test("exports every task and its displayed fields to an Excel workbook", async () => {
  const rows = Array.from({ length: 121 }, (_, index) => ({
    title: index === 0 ? "=1+1" : `Công việc ${index + 1}`,
    priority: "Cao",
    important: "Có",
    confidential: "Không",
    responsible: "Theo từng phòng",
    department: "Nhiều phòng ban",
    dueDate: "01/01/2027",
    deadline: "Quá hạn",
    status: "Đang thực hiện",
    sourceFileUrl: index === 0 ? taskSourceFileUrl({
      id: "cb492b0a-ef27-49af-80a4-db650b39b48d",
      documentId: "",
      sourceFile: { name: "source.pdf" },
    }) : "",
  }));
  const buffer = await createTaskExcel(rows);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Danh sách công việc");

  assert.equal(sheet.rowCount, 122);
  assert.deepEqual(sheet.getRow(1).values.slice(1), [
    "STT", "Công việc", "Ưu tiên", "Quan trọng", "Bảo mật", "Người phụ trách",
    "Phòng ban", "Hạn xử lý", "Tình trạng hạn", "Trạng thái", "Tệp văn bản nguồn",
  ]);
  assert.deepEqual(sheet.getRow(2).values.slice(1, 11), [1, ...Object.values(rows[0]).slice(0, -1)]);
  assert.deepEqual(sheet.getRow(122).values.slice(1, 11), [121, ...Object.values(rows[120]).slice(0, -1)]);
  assert.deepEqual(sheet.getCell("K2").value, {
    text: "Xem tệp",
    hyperlink: rows[0].sourceFileUrl,
  });
  assert.equal(sheet.getCell("K122").value, "");
  assert.equal(sheet.getCell("B2").type, ExcelJS.ValueType.String);
});

test("builds source links for linked documents, uploaded files, and missing files", () => {
  assert.equal(
    taskSourceFileUrl({ id: "task", documentId: "doc/1", sourceFile: null }),
    "https://qlcv.aiphuongtankhai.vn/api/documents/doc%2F1/source-file",
  );
  assert.equal(
    taskSourceFileUrl({ id: "task", documentId: "b4a36000-85f0-4461-a273-05f8d000bf48", sourceFile: null }),
    "https://qlcv.aiphuongtankhai.vn/api/documents/b4a36000-85f0-4461-a273-05f8d000bf48/source-file",
  );
  assert.equal(
    taskSourceFileUrl({ id: "cb492b0a-ef27-49af-80a4-db650b39b48d", documentId: "", sourceFile: { name: "source.pdf" } }),
    "https://qlcv.aiphuongtankhai.vn/api/tasks/cb492b0a-ef27-49af-80a4-db650b39b48d/source-file",
  );
  assert.equal(taskSourceFileUrl({ id: "task", documentId: "", sourceFile: null }), "");
});

test("uses the export date in the Excel filename", () => {
  assert.equal(taskExcelFileName(new Date(2026, 11, 24)), "danh-sach-cong-viec-24122026.xlsx");
  assert.equal(taskExcelFileName(new Date(2027, 0, 3)), "danh-sach-cong-viec-03012027.xlsx");
});
