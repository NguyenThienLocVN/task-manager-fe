import assert from "node:assert/strict";
import test from "node:test";
import { loadIncomingDocumentItems } from "../src/lib/document-page.ts";
import { taskCreateBody, taskFileError } from "../src/lib/task-source.ts";

const fields = {
  title: "Việc chung",
  description: "",
  documentId: null,
  organizationId: "org",
  startDate: null,
  dueDate: "2027-01-01",
  priority: 2,
  isImportant: true,
  isConfidential: false,
  departmentIds: ["a", "b"],
  mainDepartmentId: "a",
};

test("keeps JSON creation for no source and linked documents", () => {
  assert.deepEqual(JSON.parse(taskCreateBody(fields, null)), fields);
  assert.equal(JSON.parse(taskCreateBody({ ...fields, documentId: "doc" }, null)).documentId, "doc");
});

test("uploads the source with repeated departments and textual scalar values", () => {
  const file = new File(["%PDF-"], "source.pdf", { type: "application/pdf" });
  const body = taskCreateBody(fields, file);
  assert.ok(body instanceof FormData);
  assert.deepEqual(body.getAll("departmentIds"), ["a", "b"]);
  assert.equal(body.get("mainDepartmentId"), "a");
  assert.equal(body.get("priority"), "2");
  assert.equal(body.get("isImportant"), "true");
  assert.equal(body.get("isConfidential"), "false");
  assert.equal(body.has("documentId"), false);
  assert.equal(body.has("startDate"), false);
  assert.equal(body.get("file").name, "source.pdf");
  assert.throws(() => taskCreateBody({ ...fields, documentId: "doc" }, file), /vừa chọn văn bản đến/);
});

test("recognizes supported file extensions and the 25 MB limit", () => {
  assert.equal(taskFileError(new File([], "VANBAN.DOCX")), null);
  assert.equal(taskFileError(new File([], "vanban.exe")), "type");
  assert.equal(taskFileError(new File([new Uint8Array(25 * 1024 * 1024)], "limit.pdf")), null);
  assert.equal(taskFileError(new File([new Uint8Array(25 * 1024 * 1024 + 1)], "too-large.pdf")), "size");
});

test("loads all pages of the incoming document list", async () => {
  const pages = [];
  const items = await loadIncomingDocumentItems(async (page, limit) => {
    pages.push([page, limit]);
    return { data: { items: [{ id: String(page), title: `Văn bản ${page}` }], total: 2 } };
  });
  assert.deepEqual(pages, [[1, 100], [2, 100]]);
  assert.deepEqual(items.map((item) => item.id), ["1", "2"]);
});

test("reports invalid or incomplete incoming document pages", async () => {
  await assert.rejects(() => loadIncomingDocumentItems(async () => ({})), /không trả về danh sách/);
  await assert.rejects(() => loadIncomingDocumentItems(async () => ({ items: [{ id: "1" }], total: 2 })), /trùng lặp/);
  await assert.rejects(() => loadIncomingDocumentItems(async (page) => ({ items: page === 1 ? [{ id: "1" }] : [], total: 2 })), /chưa tải đầy đủ/);
});
