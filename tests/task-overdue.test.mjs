import assert from "node:assert/strict";
import test from "node:test";
import { isTaskOverdue } from "../src/lib/task-overdue.ts";

test("does not consider completed or cancelled tasks overdue", () => {
  assert.equal(isTaskOverdue("2020-01-01", "COMPLETED"), false);
  assert.equal(isTaskOverdue("2020-01-01", "CANCELLED"), false);
});

test("considers only unfinished tasks past their due date overdue", () => {
  assert.equal(isTaskOverdue("2020-01-01", "IN_PROGRESS"), true);
  assert.equal(isTaskOverdue("2999-01-01", "IN_PROGRESS"), false);
  assert.equal(isTaskOverdue("invalid-date", "IN_PROGRESS"), false);
});
