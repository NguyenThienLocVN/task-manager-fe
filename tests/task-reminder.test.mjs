import assert from "node:assert/strict";
import test from "node:test";
import { canSendTaskReminder } from "../src/lib/task-reminder.ts";

test("requires TASK_SEND_NOTI for leaders and the assigning user", () => {
  for (const role of ["LANH_DAO_PHONG", "LANH_DAO_CO_QUAN"]) {
    assert.equal(canSendTaskReminder(true, new Set([role]), false), true);
    assert.equal(canSendTaskReminder(false, new Set([role]), false), false);
  }
  assert.equal(canSendTaskReminder(true, new Set(), true), true);
  assert.equal(canSendTaskReminder(false, new Set(), true), false);
});

test("hides reminders from other users even if they have the permission", () => {
  assert.equal(canSendTaskReminder(true, new Set(["ADMIN"]), false), false);
  assert.equal(canSendTaskReminder(true, new Set(["CHUYEN_VIEN"]), false), false);
});
