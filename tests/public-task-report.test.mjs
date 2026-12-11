import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReportTaskHref,
  mergeDepartmentReportRows,
} from "../src/lib/public-task-report.ts";

const expectedDepartments = [
  "Công an phường",
  "Ban CHQS phường",
  "Phòng Văn hóa - Xã hội",
  "Phòng Kinh tế, Hạ tầng và Đô thị",
  "Văn phòng HĐND và UBND phường",
  "Trung tâm Phục vụ Hành chính công",
  "Trung tâm Dịch vụ tổng hợp",
];

const metrics = {
  total: 4,
  new: 1,
  assigned: 1,
  inProgress: 1,
  pendingReview: 0,
  completed: 1,
  cancelled: 0,
  overdue: 1,
  averageProgress: 40,
};

function reportRow(departmentName, overrides = {}) {
  return {
    organizationName: "Cơ quan",
    departmentName,
    ...metrics,
    ...overrides,
  };
}

test("always returns all seven departments with zero metrics when report is empty", () => {
  const rows = mergeDepartmentReportRows([]);

  assert.deepEqual(
    rows.map((row) => row.departmentName),
    expectedDepartments,
  );
  assert.ok(rows.every((row) => row.total === 0 && row.averageProgress === 0));
});

test("orders the seven departments, combines their report rows, and hides others", () => {
  const rows = mergeDepartmentReportRows([
    reportRow("Ban CHQS phường"),
    reportRow("  công an phường  ", { total: 2, averageProgress: 60 }),
    reportRow("Công an phường"),
    reportRow("Phòng ban không hiển thị"),
  ]);

  assert.deepEqual(
    rows.map((row) => row.departmentName),
    expectedDepartments,
  );
  assert.equal(rows[0].total, 6);
  assert.equal(rows[0].averageProgress, 140 / 3);
  assert.equal(rows[1].total, 4);
  assert.equal(rows[2].total, 0);
});

test("matches the alternate spelling of Văn hóa in API department names", () => {
  const rows = mergeDepartmentReportRows([
    reportRow("Phòng Văn hoá - Xã hội", { total: 3, completed: 2 }),
  ]);

  assert.equal(rows[2].departmentName, "Phòng Văn hóa - Xã hội");
  assert.equal(rows[2].total, 3);
  assert.equal(rows[2].completed, 2);
});

test("preserves department IDs for department-specific task links", () => {
  const rows = mergeDepartmentReportRows([
    reportRow("Phòng Kinh tế, Hạ tầng và Đô thị", {
      departmentId: "department-uuid",
    }),
  ]);

  assert.equal(rows[3].departmentId, "department-uuid");
});

test("builds a task link with status and department filters together", () => {
  const href = buildReportTaskHref({
    status: "COMPLETED",
    departmentId: "department-uuid",
  });
  const url = new URL(href, "https://example.test");

  assert.equal(url.pathname, "/quan-tri/cong-viec/nhiem-vu");
  assert.equal(url.searchParams.get("status"), "COMPLETED");
  assert.equal(url.searchParams.get("departmentId"), "department-uuid");
});

test("keeps grouped active and overdue links out of the API status filter", () => {
  const active = new URL(
    buildReportTaskHref({
      statusGroup: "active",
      departmentId: "department-uuid",
    }),
    "https://example.test",
  );
  const overdue = new URL(
    buildReportTaskHref({
      overdue: true,
      departmentId: "department-uuid",
    }),
    "https://example.test",
  );

  assert.equal(active.searchParams.get("statusGroup"), "active");
  assert.equal(active.searchParams.get("status"), null);
  assert.equal(overdue.searchParams.get("overdue"), "true");
  assert.equal(overdue.searchParams.get("status"), null);
  assert.equal(overdue.searchParams.get("departmentId"), "department-uuid");
});
