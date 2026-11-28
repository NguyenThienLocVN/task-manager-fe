import assert from "node:assert/strict";
import test from "node:test";
import { automaticTaskRoute, selectTaskRoute } from "../src/lib/task-route-selection.ts";

const routes = [
  { id: "route-a", department_id: "department-a", responsible_user_id: "user-a" },
  { id: "route-b", department_id: "department-b", responsible_user_id: "user-b" },
];

test("selects only the department leader's own route", () => {
  assert.deepEqual(automaticTaskRoute(routes, {
    isDepartmentLeader: true, departmentId: "department-b", userId: "user-a",
  }), { routeId: "route-b", matches: 1 });
  assert.deepEqual(automaticTaskRoute(routes, {
    isDepartmentLeader: true, departmentId: "department-c", userId: "user-a",
  }), { routeId: "", matches: 0 });
});

test("selects a unique responsible user's route and rejects ambiguity", () => {
  const options = { isDepartmentLeader: false, departmentId: "department-b", userId: "user-a" };
  assert.deepEqual(automaticTaskRoute(routes, options), { routeId: "route-a", matches: 1 });
  assert.deepEqual(automaticTaskRoute([...routes, { id: "route-c", responsible_user_id: "user-a" }], options),
    { routeId: "", matches: 2 });
  assert.deepEqual(automaticTaskRoute(routes, { ...options, userId: "" }), { routeId: "", matches: 0 });
});

test("accepts camel-case route fields and does not select a route without an id", () => {
  assert.deepEqual(automaticTaskRoute([
    { id: "route-a", departmentId: "department-a" },
    { departmentId: "department-a" },
  ], { isDepartmentLeader: true, departmentId: "department-a", userId: "" }),
  { routeId: "route-a", matches: 1 });
});

test("only organization leaders can change the selected route", () => {
  const options = {
    canChoose: false, selectedRouteId: "route-b", isDepartmentLeader: true,
    departmentId: "department-a", userId: "user-a",
  };
  assert.equal(selectTaskRoute(routes, options).routeId, "route-a");
  assert.equal(selectTaskRoute(routes, { ...options, canChoose: true }).routeId, "route-b");
  assert.equal(selectTaskRoute(routes, { ...options, canChoose: true, selectedRouteId: "missing" }).routeId, "");
});
