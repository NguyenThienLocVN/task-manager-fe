import assert from "node:assert/strict";
import test from "node:test";
import {
  canSendTaskAlerts,
  getTaskAlertRecipients,
  readTaskAlertAttemptCount,
  readTaskAlertAttemptNumber,
  readTaskAlertSentCount,
} from "../src/lib/task-alerts.ts";

test("active, unlocked organization and department leaders can send task alerts", () => {
  assert.equal(canSendTaskAlerts(new Set(["LANH_DAO_CO_QUAN"]), true, false), true);
  assert.equal(canSendTaskAlerts(new Set(["LANH_DAO_PHONG"]), true, false), true);
  assert.equal(canSendTaskAlerts(new Set(["LANH_DAO_CO_QUAN"]), false, false), false);
  assert.equal(canSendTaskAlerts(new Set(["LANH_DAO_CO_QUAN"]), true, true), false);
});

test("responsible recipients are restricted to the selected task route", () => {
  const users = [
    { id: "responsible", isActive: true, isLocked: false },
    { id: "other", isActive: true, isLocked: false },
    { id: "inactive", isActive: false, isLocked: false },
    { id: "locked", isActive: true, isLocked: true },
  ];

  assert.deepEqual(
    getTaskAlertRecipients(users, {
      recipientType: "RESPONSIBLE",
      responsibleUserId: "responsible",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_CO_QUAN"]),
    }).map(({ id }) => id),
    ["responsible"],
  );
});

test("department leader recipients must be active, unlocked leaders in that department", () => {
  const users = [
    { id: "leader-a", departmentId: "dept-a", roles: ["LANH_DAO_PHONG"] },
    { id: "leader-b", departmentId: "dept-b", roles: ["LANH_DAO_PHONG"] },
    { id: "staff", departmentId: "dept-a", roles: ["CHUYEN_VIEN"] },
    {
      id: "inactive-leader",
      departmentId: "dept-a",
      roles: ["LANH_DAO_PHONG"],
      isActive: false,
    },
    {
      id: "locked-leader",
      departmentId: "dept-a",
      roles: ["LANH_DAO_PHONG"],
      isLocked: true,
    },
  ];

  assert.deepEqual(
    getTaskAlertRecipients(users, {
      recipientType: "DEPARTMENT_LEADER",
      responsibleUserId: "",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_CO_QUAN"]),
    }).map(({ id }) => id),
    ["leader-a"],
  );
});

test("department leaders can alert only the responsible specialist in their department", () => {
  const users = [
    { id: "specialist", departmentId: "dept-a", roles: ["CHUYEN_VIEN"] },
    { id: "leader", departmentId: "dept-a", roles: ["LANH_DAO_PHONG"] },
    { id: "other-specialist", departmentId: "dept-b", roles: ["CHUYEN_VIEN"] },
  ];

  assert.deepEqual(
    getTaskAlertRecipients(users, {
      recipientType: "RESPONSIBLE",
      responsibleUserId: "specialist",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_PHONG"]),
    }).map(({ id }) => id),
    ["specialist"],
  );
  assert.deepEqual(
    getTaskAlertRecipients(users, {
      recipientType: "RESPONSIBLE",
      responsibleUserId: "leader",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_PHONG"]),
    }),
    [],
  );
  assert.deepEqual(
    getTaskAlertRecipients(users, {
      recipientType: "DEPARTMENT_LEADER",
      responsibleUserId: "",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_PHONG"]),
    }),
    [],
  );
});

test("department leaders can still select the assigned specialist when account role metadata is omitted", () => {
  const assignedSpecialist = {
    id: "specialist",
    departmentId: "dept-a",
    roles: [],
  };

  assert.deepEqual(
    getTaskAlertRecipients([assignedSpecialist], {
      recipientType: "RESPONSIBLE",
      responsibleUserId: "specialist",
      departmentId: "dept-a",
      senderRoles: new Set(["LANH_DAO_PHONG"]),
    }),
    [assignedSpecialist],
  );
});

test("reads per-attempt and aggregate alert counts from API history fields", () => {
  assert.equal(readTaskAlertAttemptNumber({ attempt_number: 2 }), 2);
  assert.equal(readTaskAlertAttemptNumber({ attemptNumber: "3" }), 3);
  assert.equal(readTaskAlertAttemptNumber({ attempt_number: 0 }), null);
  assert.equal(
    readTaskAlertAttemptCount({ task_attempt_count: 3 }),
    3,
  );
  assert.equal(
    readTaskAlertAttemptCount({
      task_attempt_count: 3,
      recipient_method_attempt_count: 4,
    }),
    3,
  );
  assert.equal(
    readTaskAlertAttemptCount({ taskAttemptCount: "4" }),
    4,
  );
  assert.equal(
    readTaskAlertAttemptCount({ recipient_method_attempt_count: 5 }),
    5,
  );
  assert.equal(
    readTaskAlertAttemptCount({ recipient_method_attempt_count: 4 }),
    4,
  );
  assert.equal(
    readTaskAlertAttemptCount({ recipientMethodAttemptCount: "5" }),
    5,
  );
  assert.equal(readTaskAlertSentCount({ recipient_method_sent_count: "2" }), 2);
  assert.equal(readTaskAlertSentCount({ recipientMethodSentCount: 3 }), 3);
  assert.equal(readTaskAlertSentCount({}), 0);
});
