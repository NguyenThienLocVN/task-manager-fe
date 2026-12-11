import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskFilterQuery } from "../src/lib/task-filter-query.ts";

test("combines status, overdue, and department filters in one request query", () => {
  assert.equal(
    buildTaskFilterQuery({
      status: "COMPLETED",
      overdue: "false",
      departmentId: "department-uuid",
    }),
    "?status=COMPLETED&overdue=false&departmentId=department-uuid",
  );
});

test("omits unselected filters but preserves overdue=false", () => {
  assert.equal(
    buildTaskFilterQuery({ overdue: "false" }),
    "?overdue=false",
  );
  assert.equal(buildTaskFilterQuery({ overdue: "all" }), "");
});
