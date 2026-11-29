import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLegacyOffice } from "../src/lib/legacy-office-preview.ts";

test("previews a DOC locally with its Unicode text", async () => {
  const file = await readFile(new URL("./fixtures/legacy-preview.doc", import.meta.url));
  const preview = await readLegacyOffice(file, "doc");
  assert.equal(preview.type, "word");
  assert.match(preview.html, /Nội dung kiểm tra DOC/);
  assert.ok(preview.warnings.length);
});

test("previews XLS sheets and truncates rows and columns", async () => {
  const file = await readFile(new URL("./fixtures/legacy-preview.xls", import.meta.url));
  const preview = await readLegacyOffice(file, "xls");
  assert.equal(preview.type, "excel");
  assert.deepEqual(preview.sheets.map((sheet) => sheet.name), ["Tổng hợp", "Giới hạn"]);
  assert.deepEqual(preview.sheets[0].rows.map((row) => row.map((cell) => cell.text)), [
    ["Công việc", "42"],
    ["2024-04-02", "true"],
  ]);
  assert.equal(preview.sheets[0].truncated, false);
  assert.equal(preview.sheets[1].rows.length, 500);
  assert.equal(preview.sheets[1].rows[499].length, 100);
  assert.equal(preview.sheets[1].rows[499][99].text, "Trong giới hạn");
  assert.equal(preview.sheets[1].truncated, true);
});

test("rejects malformed legacy files", async () => {
  for (const kind of ["doc", "xls"]) {
    await assert.rejects(readLegacyOffice(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer, kind));
  }
});
