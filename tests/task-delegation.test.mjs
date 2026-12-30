import assert from "node:assert/strict";
import test from "node:test";
import { canDelegateTask } from "../src/lib/task-delegation.ts";

const assigned = {
  hasPermission: true,
  isDepartmentLeader: false,
  isOrganizationLeader: true,
  isMultiDepartment: false,
  hasRoute: true,
  routeType: "DEPARTMENT",
  routeStatus: "PENDING",
  workStatus: "ASSIGNED",
  responsibleUserId: "",
};

test("organization leaders can delegate an unassigned department task with permission", () => {
  assert.equal(canDelegateTask(assigned), true);
  assert.equal(canDelegateTask({ ...assigned, hasPermission: false }), false);
  assert.equal(canDelegateTask({ ...assigned, isOrganizationLeader: false }), false);
  assert.equal(canDelegateTask({ ...assigned, responsibleUserId: "user" }), false);
  assert.equal(canDelegateTask({ ...assigned, workStatus: "IN_PROGRESS" }), false);
  assert.equal(canDelegateTask({ ...assigned, routeType: "DIRECT" }), false);
});

test("shared tasks require a selected pending or accepted route", () => {
  const shared = { ...assigned, isMultiDepartment: true };
  assert.equal(canDelegateTask(shared), true);
  assert.equal(canDelegateTask({ ...shared, routeStatus: "ACCEPTED" }), true);
  assert.equal(canDelegateTask({ ...shared, routeStatus: "REJECTED" }), false);
  assert.equal(canDelegateTask({ ...shared, routeStatus: "ACCEPTED", hasRoute: false }), false);
});

test("department leaders retain existing delegation behavior", () => {
  const leader = { ...assigned, isOrganizationLeader: false, isDepartmentLeader: true };
  assert.equal(canDelegateTask({ ...leader, workStatus: "IN_PROGRESS", responsibleUserId: "user" }), true);
  assert.equal(canDelegateTask({ ...leader, workStatus: "COMPLETED" }), false);
  assert.equal(canDelegateTask({ ...leader, isMultiDepartment: true, routeStatus: "PENDING" }), false);
  assert.equal(canDelegateTask({ ...leader, isMultiDepartment: true, routeStatus: "ACCEPTED" }), true);
});
