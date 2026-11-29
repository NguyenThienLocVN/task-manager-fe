import assert from "node:assert/strict";
import test from "node:test";
import { departmentAssignment, departmentRoleLabel } from "../src/lib/task-departments.ts";

test("requires a selected main department among unique recipients", () => {
  assert.deepEqual(departmentAssignment(["a", "b"], "a"), { departmentIds: ["a", "b"], mainDepartmentId: "a" });
  assert.deepEqual(departmentAssignment(["a"], "a"), { departmentIds: ["a"], mainDepartmentId: "a" });
  assert.ok(departmentAssignment([], "").error);
  assert.ok(departmentAssignment(["a", "b"], "").error);
  assert.ok(departmentAssignment(["a", "b"], "c").error);
  assert.ok(departmentAssignment(["a", "a"], "a").error);
});

test("does not infer roles for older routes", () => {
  assert.equal(departmentRoleLabel("MAIN"), "Phụ trách chính");
  assert.equal(departmentRoleLabel("COORDINATE"), "Phối hợp");
  assert.equal(departmentRoleLabel(null), "Chưa xác định");
  assert.equal(departmentRoleLabel(undefined), "Chưa xác định");
  assert.equal(departmentRoleLabel("OTHER"), "OTHER");
});
