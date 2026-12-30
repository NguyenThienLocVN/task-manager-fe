"use client";

import { FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ClipboardList, Clock3, Download, FileText, Inbox, LoaderCircle, MailWarning, MessageSquare, Plus, Search, Send, ShieldAlert, Trash2, Upload, UserRound, UsersRound, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { filterTasksByScope, getTaskScope } from "@/lib/auth/task-scope";
import { apiRequest } from "@/lib/auth/api";
import { selectTaskRoute } from "@/lib/task-route-selection";
import { canSendTaskReminder } from "@/lib/task-reminder";
import { isTaskOverdue } from "@/lib/task-overdue";
import { buildTaskFilterQuery } from "@/lib/task-filter-query";
import { departmentAssignment, departmentRoleLabel } from "@/lib/task-departments";
import { canDelegateTask } from "@/lib/task-delegation";
import { createTaskExcel, taskExcelFileName, taskSourceFileUrl } from "@/lib/task-excel";
import { loadIncomingDocumentItems } from "@/lib/document-page";
import { TASK_FILE_ACCEPT, taskCreateBody, taskFileError } from "@/lib/task-source";
import {
  canSendTaskAlerts,
  getTaskAlertRecipients,
  hasTaskAlertRole,
  readTaskAlertAttemptCount,
  readTaskAlertAttemptNumber,
  readTaskAlertSentCount,
  type TaskAlertRecipientType,
} from "@/lib/task-alerts";
import FilePreviewModal, { type PreviewFile } from "@/components/common/FilePreviewModal";

type TaskStatus =
  | "NEW"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "PENDING_REVIEW"
  | "COMPLETED"
  | "CANCELLED";
type TaskSummaryFilter = "all" | "active" | "overdue" | "completed";
type Task = {
  id: string;
  code: string;
  title: string;
  description: string;
  documentId: string;
  sourceFile: { name: string } | null;
  organizationId: string;
  departmentId: string;
  departmentName: string;
  organizationName: string;
  assignedById: string;
  createdById: string;
  assignedByName: string;
  responsibleUserId: string;
  responsibleUserName: string;
  startDate: string;
  dueDate: string;
  priority: string;
  status: TaskStatus;
  progress: number;
  result: string;
  resultFiles: TaskResultFile[];
  isMultiDepartment: boolean;
  isImportant: boolean;
  isConfidential: boolean;
  alertCount: number;
};
type TaskResultFile = {
  id: string;
  name: string;
  size: number | null;
  downloadUrl: string;
  routeId: string;
};
type Option = { id: string; name: string; departmentId?: string; organizationId?: string; isActive?: boolean; isLocked?: boolean; email?: string; roles?: string[]; previewName?: string; filename?: string; processingType?: "NEEDS_PROCESSING" | "READ_ONLY" };
type TaskAlertMethod = "IN_APP" | "EMAIL";
type TaskAlertHistory = {
  items: Record<string, unknown>[];
  total: number;
  sent: number;
  failed: number;
  pending: number;
};
type TaskForm = {
  title: string;
  description: string;
  documentId: string;
  departmentId: string;
  departmentIds: string[];
  mainDepartmentId: string;
  assigneeId: string;
  startDate: string;
  dueDate: string;
  priority: string;
  assignmentMode: "department" | "direct" | "multiple";
  isImportant: boolean;
  isConfidential: boolean;
};
type DetailData = {
  task: Task;
  subtasks: Record<string, unknown>[];
  assignments: Record<string, unknown>[];
  progress: Record<string, unknown>[];
  comments: Record<string, unknown>[];
  history: Record<string, unknown>[];
  routes: Record<string, unknown>[];
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  NEW: "Mới",
  ASSIGNED: "Đã giao",
  IN_PROGRESS: "Đang thực hiện",
  PENDING_REVIEW: "Chờ phê duyệt",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};
const PRIORITIES = [
  { value: "low", label: "Thấp" },
  { value: "medium", label: "Trung bình" },
  { value: "high", label: "Cao" },
  { value: "urgent", label: "Khẩn" },
];
const TASK_PRIORITY_VALUES: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 5,
};
const PRIORITY_LABELS: Record<string, string> = {
  "1": "Thấp",
  "2": "Trung bình",
  "3": "Cao",
  "4": "Khẩn",
  low: "Thấp",
  medium: "Trung bình",
  high: "Cao",
  urgent: "Khẩn",
};
const INITIAL_FORM: TaskForm = {
  title: "",
  description: "",
  documentId: "",
  departmentId: "",
  departmentIds: [],
  mainDepartmentId: "",
  assigneeId: "",
  startDate: new Date().toISOString().slice(0, 10),
  dueDate: "",
  priority: "medium",
  assignmentMode: "department",
  isImportant: false,
  isConfidential: false,
};
const panelClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const inputClass =
  "w-full rounded-xl border font-normal border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100";
const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function normalizeResultFiles(value: unknown): TaskResultFile[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    const item = record(entry);
    if (!item) return [];
    const rawSize = Number(item.size ?? item.fileSize ?? item.file_size);
    const downloadUrl = text(
      item.downloadUrl ?? item.download_url ?? item.url ?? item.fileUrl ?? item.file_url,
    );
    return [{
      id: text(item.id) || `${index}`,
      name: text(
        item.fileName ?? item.file_name ?? item.originalFileName ??
          item.original_file_name ?? item.originalName ?? item.original_name ??
          item.filename ?? item.name,
      ) || "Tệp kết quả",
      size: Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : null,
      downloadUrl,
      routeId: text(item.routeId ?? item.route_id),
    }];
  });
}

function resultFileHref(url: string): string {
  let path = url;
  if (/^https?:\/\//i.test(url)) {
    if (!URL.canParse(url)) return "";
    const parsedUrl = new URL(url);
    path = `${parsedUrl.pathname}${parsedUrl.search}`;
  }
  if (path.startsWith("/api/")) return path;
  return `/api/${path.replace(/^\/+/, "")}`;
}

function read(value: Record<string, unknown>, camel: string, snake: string): unknown {
  return value[camel] ?? value[snake];
}

function unwrap(value: unknown): unknown {
  const wrapper = record(value);
  return wrapper && "data" in wrapper ? wrapper.data : value;
}

function list(value: unknown, label: string): unknown[] {
  const payload = unwrap(value);
  if (Array.isArray(payload)) return payload;
  const wrapper = record(payload);
  if (wrapper && Array.isArray(wrapper.items)) return wrapper.items;
  throw new Error(`API không trả về danh sách ${label} hợp lệ.`);
}

function normalizeTask(value: unknown): Task {
  const outer = record(value);
  const nested = outer && record(outer.task);
  const item = nested ? { ...outer, ...nested } : outer;
  const taskId = item && !nested && (item.route_status !== undefined || item.routeStatus !== undefined)
    ? item.task_id ?? item.taskId ?? item.id
    : item?.id;
  if (!item || (typeof taskId !== "string" && typeof taskId !== "number")) {
    throw new Error("Dữ liệu nhiệm vụ không có mã định danh hợp lệ.");
  }
  const department = record(item.department);
  const organization = record(item.organization);
  const assignee = record(item.responsibleUser ?? item.responsible_user ?? item.assignee);
  const assigner = record(
    item.assignedByUser ?? item.assigned_by_user ?? item.assigner ??
      item.assignedBy ?? item.assigned_by ?? item.createdByUser ??
      item.created_by_user ?? item.createdBy ?? item.created_by,
  );
  const assignedByValue = read(item, "assignedBy", "assigned_by");
  const createdByValue = read(item, "createdBy", "created_by");
  const sourceFile = record(read(item, "sourceFile", "source_file"));
  const status = text(item.status).toUpperCase() as TaskStatus;
  const progress = Number(read(item, "progressPercent", "progress_percent"));
  return {
    id: String(taskId),
    code: text(read(item, "taskCode", "task_code")),
    title: text(item.title) || "Nhiệm vụ không có tiêu đề",
    description: text(item.description),
    documentId: text(read(item, "documentId", "document_id")),
    sourceFile: sourceFile ? {
      name: text(sourceFile.fileName ?? sourceFile.file_name ?? sourceFile.originalFileName ??
        sourceFile.original_file_name ?? sourceFile.originalName ?? sourceFile.original_name ??
        sourceFile.filename ?? sourceFile.name) || "Tệp văn bản nguồn",
    } : null,
    organizationId: text(read(item, "organizationId", "organization_id") ?? organization?.id),
    departmentId: text(read(item, "departmentId", "department_id") ?? department?.id),
    departmentName: text(department?.name ?? item.departmentName ?? item.department_name),
    organizationName: text(organization?.name ?? item.organizationName ?? item.organization_name),
    assignedById: text(
      (record(assignedByValue)?.id ?? assignedByValue) ??
        read(item, "assignedByUserId", "assigned_by_user_id") ??
        read(item, "createdByUserId", "created_by_user_id") ??
        (record(createdByValue)?.id ?? createdByValue) ??
        assigner?.id,
    ),
    createdById: text(read(item, "createdByUserId", "created_by_user_id") ?? record(createdByValue)?.id ?? createdByValue),
    assignedByName: text(
      assigner?.fullName ?? assigner?.full_name ?? assigner?.name ??
      item.assignedByName ?? item.assigned_by_name ??
      item.createdByName ?? item.created_by_name,
    ),
    responsibleUserId: text(
      read(item, "responsibleUserId", "responsible_user_id") ?? assignee?.id,
    ),
    responsibleUserName: text(
      assignee?.fullName ?? assignee?.full_name ?? assignee?.name ??
      item.responsibleUserName ?? item.responsible_user_name,
    ),
    startDate: text(read(item, "startDate", "start_date")),
    dueDate: text(read(item, "dueDate", "due_date")),
    priority: text(item.priority).toLowerCase() || "medium",
    status: Object.hasOwn(STATUS_LABELS, status) ? status : "NEW",
    progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0,
    result: text(item.result),
    resultFiles: normalizeResultFiles(
      read(item, "resultFiles", "result_files"),
    ),
    isMultiDepartment: item.isMultiDepartment === true || item.is_multi_department === true,
    isImportant: item.isImportant === true || item.is_important === true,
    isConfidential: item.isConfidential === true || item.is_confidential === true,
    alertCount: readTaskAlertAttemptCount(item) ?? 0,
  };
}

function resolveTaskNames(
  task: Task,
  users: Option[],
  departments: Option[],
): Task {
  return {
    ...task,
    departmentName:
      task.departmentName ||
      departments.find((department) => department.id === task.departmentId)
        ?.name ||
      "",
    responsibleUserName:
      task.responsibleUserName ||
      users.find((user) => user.id === task.responsibleUserId)?.name ||
      "",
    assignedByName:
      task.assignedByName ||
      users.find((user) => user.id === task.assignedById)?.name ||
      "",
  };
}

function normalizeOption(value: unknown, kind: "user" | "department" | "organization" | "document"): Option | null {
  const item = record(value);
  if (!item || (typeof item.id !== "string" && typeof item.id !== "number")) return null;
  const department = record(item.department);
  const organization = record(item.organization);
  const rawRoles = item.roles ?? item.userRoles ?? item.user_roles;
  const roles = Array.isArray(rawRoles)
    ? [...new Set(rawRoles.flatMap((role) => {
        if (typeof role === "string") return [role];
        const roleRecord = record(role);
        const nestedRole = roleRecord && record(roleRecord.role);
        return [
          roleRecord?.code,
          roleRecord?.roleCode,
          roleRecord?.role_code,
          roleRecord?.name,
          roleRecord?.roleName,
          roleRecord?.role_name,
          nestedRole?.code,
          nestedRole?.name,
        ].map(text).filter(Boolean);
      }))]
    : [];
  const active = read(item, "isActive", "is_active");
  const locked = read(item, "isLocked", "is_locked");
  const name =
    kind === "user"
      ? item.fullName ?? item.full_name ?? item.name ?? item.username
      : item.name ?? item.title;
  if (typeof name !== "string" || !name) return null;
  return {
    id: String(item.id),
    name: kind === "document" && text(item.documentNo ?? item.document_no)
      ? `${text(item.documentNo ?? item.document_no)} · ${name}`
      : name,
    departmentId: text(read(item, "departmentId", "department_id") ?? department?.id),
    organizationId: text(read(item, "organizationId", "organization_id") ?? organization?.id),
    isActive: active !== false && active !== 0,
    isLocked: locked === true || locked === 1,
    ...(kind === "user" ? { email: text(item.email), roles } : {}),
    ...(kind === "document" ? {
      processingType:
        read(item, "processingType", "processing_type") === "READ_ONLY"
          ? "READ_ONLY"
          : "NEEDS_PROCESSING",
      previewName: text(item.title),
      filename: text(read(item, "fileUrl", "file_url")),
    } : {}),
  };
}

function asObjectList(value: unknown): Record<string, unknown>[] {
  return list(value, "chi tiết").map(record).filter((item): item is Record<string, unknown> => Boolean(item));
}

function displayDate(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
}

function displayDateTime(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("hour")}:${part("minute")} ${part("day")}/${part("month")}/${part("year")}`;
}

function priorityLabel(value: string): string {
  return PRIORITY_LABELS[value.toLowerCase()] ?? value;
}

function remainingDays(dueDateValue: string): number | null {
  if (!dueDateValue) return null;
  const datePart = dueDateValue.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const parsedDate = new Date(dueDateValue);
  if (Number.isNaN(parsedDate.getTime())) return null;

  const dueDate = datePart
    ? new Date(`${datePart}T00:00:00Z`)
    : parsedDate;
  const today = new Date();
  const dueDay = Date.UTC(
    dueDate.getUTCFullYear(),
    dueDate.getUTCMonth(),
    dueDate.getUTCDate(),
  );
  const todayDay = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  return Math.round((dueDay - todayDay) / 86_400_000);
}

function deadlineReminder(task: Task): { label: string; tone: string } | null {
  if (!task.dueDate || ["COMPLETED", "CANCELLED"].includes(task.status)) {
    return null;
  }
  const days = remainingDays(task.dueDate);
  if (days === null || days < 0 || days > 7) return null;
  if (days === 0) {
    return { label: "Hạn hôm nay", tone: "bg-rose-50 text-rose-700" };
  }
  return {
    label: `Còn ${days} ngày`,
    tone:
      days === 1
        ? "bg-rose-50 text-rose-700"
        : days <= 3
          ? "bg-amber-50 text-amber-700"
          : "bg-sky-50 text-sky-700",
  };
}

function statusStyle(status: TaskStatus): string {
  if (status === "COMPLETED") return "bg-emerald-50 text-emerald-700";
  if (status === "IN_PROGRESS") return "bg-blue-50 text-blue-700";
  if (status === "PENDING_REVIEW") return "bg-violet-50 text-violet-700";
  if (status === "CANCELLED") return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-800";
}

function itemTitle(value: Record<string, unknown>): string {
  return text(value.title ?? value.content ?? value.action ?? value.event ?? value.note ?? value.result) || "Cập nhật";
}

function historyAction(value: Record<string, unknown>): string {
  return text(
    value.action ??
      value.event ??
      value.type ??
      value.actionType ??
      value.action_type ??
      value.eventType ??
      value.event_type ??
      value.activityType ??
      value.activity_type ??
      value.title,
  )
    .trim()
    .toUpperCase()
    .replaceAll("-", "_")
    .replaceAll(" ", "_");
}

function reviewDecision(value: Record<string, unknown>): "APPROVED" | "REJECTED" | null {
  const action = historyAction(value);
  if (
    ["REJECT", "REJECTED", "TASK_REJECTED", "RETURN", "RETURNED"].includes(
      action,
    )
  ) {
    return "REJECTED";
  }
  if (
    ["APPROVE", "APPROVED", "TASK_APPROVED"].includes(action)
  ) {
    return "APPROVED";
  }

  const decisionFields = [
    value.decision,
    value.reviewDecision,
    value.review_decision,
    value.reviewStatus,
    value.review_status,
    value.outcome,
    value.reviewResult,
    value.review_result,
    value.resultStatus,
    value.result_status,
    value.result,
  ];
  const textFields = [
    value.title,
    value.content,
    value.description,
    value.comment,
    value.note,
  ];
  const signals = [...decisionFields, ...textFields]
    .filter((signal): signal is string => typeof signal === "string")
    .map((signal) => signal.trim().toUpperCase());

  if (
    value.approved === false ||
    value.isApproved === false ||
    value.is_approved === false ||
    signals.some((signal) =>
      ["REJECT", "REJECTED", "RETURN", "RETURNED", "TỪ CHỐI", "BỊ TỪ CHỐI"].some(
        (term) => signal.includes(term),
      ),
    )
  ) {
    return "REJECTED";
  }
  if (
    value.approved === true ||
    value.isApproved === true ||
    value.is_approved === true ||
    signals.some((signal) =>
      ["APPROVE", "APPROVED", "ĐƯỢC PHÊ DUYỆT", "ĐÃ PHÊ DUYỆT"].some(
        (term) => signal.includes(term),
      ),
    )
  ) {
    return "APPROVED";
  }

  const resultingStatus = text(
    value.newStatus ??
      value.new_status ??
      value.statusAfter ??
      value.status_after ??
      value.toStatus ??
      value.to_status ??
      value.status,
  )
    .trim()
    .toUpperCase();
  if (
    ["REVIEW", "TASK_REVIEW", "TASK_REVIEWED"].includes(action) &&
    ["IN_PROGRESS", "ASSIGNED"].includes(resultingStatus)
  ) {
    return "REJECTED";
  }
  if (
    ["REVIEW", "TASK_REVIEW", "TASK_REVIEWED"].includes(action) &&
    resultingStatus === "COMPLETED"
  ) {
    return "APPROVED";
  }
  return null;
}

function isReviewHistoryItem(value: Record<string, unknown>): boolean {
  const action = historyAction(value);
  return (
    ["REVIEW", "TASK_REVIEW", "TASK_REVIEWED", "SUBMIT_REVIEW", "TASK_SUBMITTED", "TASK_APPROVED", "TASK_REJECTED"].includes(action) ||
    action.includes("REVIEW") ||
    ["APPROVE", "APPROVED", "REJECT", "REJECTED", "RETURN", "RETURNED"].includes(action) ||
    action.includes("TỪ CHỐI") ||
    action.includes("REJECT") ||
    action.includes("APPROV") ||
    text(value.title ?? value.content ?? value.event)
      .toUpperCase()
      .includes("DUYỆT KẾT QUẢ") ||
    reviewDecision(value) !== null
  );
}

function historyItemTitle(value: Record<string, unknown>): string {
  const title = itemTitle(value);
  const action = historyAction(value);
  if (isReviewHistoryItem(value)) {
    const decision = reviewDecision(value);
    if (decision === "REJECTED") return "Bị từ chối, yêu cầu làm lại";
    if (decision === "APPROVED") return "Được phê duyệt";
  }
  if (["SUBMIT_REVIEW", "TASK_SUBMITTED"].includes(action)) {
    return "Đã trình kết quả để phê duyệt.";
  }
  const actionLabels: Record<string, string> = {
    ROUTE: "Giao việc",
    ACCEPT: "Tiếp nhận",
    DELEGATE: "Phân công",
    PROGRESS: "Cập nhật tiến độ",
    SUBMIT_REVIEW: "Trình phê duyệt",
    REVIEW: "Đã xem xét kết quả",
    TASK_REVIEWED: "Đã hoàn tất xem xét kết quả",
    APPROVE: "Được phê duyệt",
    APPROVED: "Được phê duyệt",
    REJECT: "Bị từ chối, yêu cầu làm lại",
    REJECTED: "Bị từ chối, yêu cầu làm lại",
    TASK_REJECTED: "Bị từ chối, yêu cầu làm lại",
    COMMENT: "Trao đổi",
    CREATE: "Tạo công việc",
    UPDATE: "Cập nhật công việc",
    DELETE: "Xóa công việc",
    CANCEL: "Hủy công việc",
    REMINDER: "Gửi email thông báo đến cán bộ phụ trách",
  };
  const labelAction = action === "TASK_REVIEW" ? "REVIEW" : action;
  return actionLabels[labelAction] ?? actionLabels[title.trim().toUpperCase()] ?? title;
}

function itemActor(value: Record<string, unknown>, users: Option[]): string {
  const actorReferences = [
    value.user,
    value.actor,
    value.actionBy,
    value.action_by,
    value.actionByUser,
    value.action_by_user,
    value.changedBy,
    value.changed_by,
    value.changedByUser,
    value.changed_by_user,
    value.updatedBy,
    value.updated_by,
    value.updatedByUser,
    value.updated_by_user,
    value.reviewer,
    value.reviewerUser,
    value.reviewer_user,
    value.approver,
    value.approverUser,
    value.approver_user,
    value.reviewedBy,
    value.reviewed_by,
    value.reviewedByUser,
    value.reviewed_by_user,
    value.approvedBy,
    value.approved_by,
    value.approvedByUser,
    value.approved_by_user,
    value.rejectedBy,
    value.rejected_by,
    value.performedBy,
    value.performed_by,
    value.performedByUser,
    value.performed_by_user,
    value.createdByUser,
    value.created_by_user,
    value.createdBy,
    value.created_by,
    value.author,
    value.sender,
  ];
  const actors = actorReferences
    .map(record)
    .filter((actor): actor is Record<string, unknown> => Boolean(actor));
  for (const actor of actors) {
    const name = text(
      actor.fullName ?? actor.full_name ?? actor.name ?? actor.username,
    );
    if (name) return name;
  }

  const name = text(
    value.userName ??
      value.user_name ??
      value.actorName ??
      value.actor_name ??
    value.actionByName ??
    value.action_by_name ??
    value.changedByName ??
    value.changed_by_name ??
    value.updatedByName ??
    value.updated_by_name ??
    value.authorName ??
    value.author_name ??
      value.senderName ??
      value.sender_name ??
      value.reviewerName ??
      value.reviewer_name ??
      value.approverName ??
      value.approver_name ??
      value.reviewedByName ??
      value.reviewed_by_name ??
      value.approvedByName ??
      value.approved_by_name ??
      value.rejectedByName ??
      value.rejected_by_name ??
      value.performedByName ??
      value.performed_by_name ??
      value.createdByUserName ??
      value.created_by_user_name ??
      value.reviewedBy ??
      value.reviewed_by ??
      value.approvedBy ??
      value.approved_by ??
      value.rejectedBy ??
      value.rejected_by ??
      value.createdByName ??
      value.created_by_name,
  );
  if (name) return name;

  const actorId = text(
    actorReferences.find(
      (actor) => typeof actor === "string" || typeof actor === "number",
    ) ??
    actors.find((actor) => actor.id !== undefined)?.id ??
      value.userId ??
      value.user_id ??
      value.actorId ??
      value.actor_id ??
      value.actionById ??
      value.action_by_id ??
      value.changedById ??
      value.changed_by_id ??
      value.updatedById ??
      value.updated_by_id ??
      value.reviewerId ??
      value.reviewer_id ??
      value.approverId ??
      value.approver_id ??
      value.reviewedById ??
      value.reviewed_by_id ??
      value.approvedById ??
      value.approved_by_id ??
      value.rejectedById ??
      value.rejected_by_id ??
      value.performedById ??
      value.performed_by_id ??
      value.createdByUserId ??
      value.created_by_user_id ??
      value.createdById ??
      value.created_by_id ??
      value.authorId ??
      value.author_id ??
      value.senderId ??
      value.sender_id,
  );
  const matchedUser = users.find((user) => user.id === actorId);
  if (matchedUser) return matchedUser.name;
  return users.find(
    (user) => user.name.trim().toLocaleLowerCase("vi-VN") === actorId.trim().toLocaleLowerCase("vi-VN"),
  )?.name ?? "";
}

function itemDate(value: Record<string, unknown>): string {
  return text(
    value.createdAt ??
      value.created_at ??
      value.reviewedAt ??
      value.reviewed_at ??
      value.occurredAt ??
      value.occurred_at ??
      value.timestamp ??
      value.updatedAt ??
      value.updated_at ??
      value.assignedAt ??
      value.assigned_at,
  );
}

function sortTimelineItems(items: Record<string, unknown>[]): Record<string, unknown>[] {
  return items
    .map((item, index) => {
      const date = itemDate(item);
      const numericTimestamp = Number(date);
      const timestamp =
        Number.isFinite(numericTimestamp) && /^\d{10,13}$/.test(date)
          ? numericTimestamp < 1_000_000_000_000
            ? numericTimestamp * 1000
            : numericTimestamp
          : Date.parse(date);
      return { item, index, timestamp };
    })
    .sort((left, right) => {
      const leftHasDate = Number.isFinite(left.timestamp);
      const rightHasDate = Number.isFinite(right.timestamp);
      if (leftHasDate && rightHasDate) return left.timestamp - right.timestamp || left.index - right.index;
      if (leftHasDate) return -1;
      if (rightHasDate) return 1;
      return left.index - right.index;
    })
    .map(({ item }) => item);
}

function currentTaskRoute(
  routes: Record<string, unknown>[],
): Record<string, unknown> | null {
  return routes.reduce<Record<string, unknown> | null>(
    (latest, route) => {
      if (!latest) return route;
      const routeTime = Date.parse(text(read(route, "issuedAt", "issued_at")));
      const latestTime = Date.parse(
        text(read(latest, "issuedAt", "issued_at")),
      );
      return routeTime >= latestTime ? route : latest;
    },
    null,
  );
}

function routeResponsibleUserId(route: Record<string, unknown> | null): string {
  const responsibleUser = record(
    route?.responsibleUser ?? route?.responsible_user,
  );
  return text(
    route ? read(route, "responsibleUserId", "responsible_user_id") : "",
  ) || text(responsibleUser?.id);
}

function assignmentUserId(value: Record<string, unknown>): string {
  const user = record(value.user);
  return text(read(value, "userId", "user_id") ?? user?.id);
}

function assignmentUserName(
  value: Record<string, unknown>,
  users: Option[],
): string {
  const user = record(value.user);
  const userId = assignmentUserId(value);
  const knownUser = users.find((item) => item.id === userId);
  return text(
    user?.fullName ??
      user?.full_name ??
      user?.name ??
      value.userName ??
      value.user_name ??
      knownUser?.name,
  );
}

type TaskWorkspaceProps = {
  taskId?: string;
  initialFilters?: {
    status?: string;
    statusGroup?: string;
    departmentId?: string;
    overdue?: string;
  };
};

export default function TaskWorkspace({
  taskId,
  initialFilters,
}: TaskWorkspaceProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission, user } = useAuth();
  const scope = getTaskScope(user);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [inboxTasks, setInboxTasks] = useState<Task[]>([]);
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<Option[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [organizations, setOrganizations] = useState<Option[]>([]);
  const [documents, setDocuments] = useState<Option[]>([]);
  const [activeView, setActiveView] = useState<"all" | "mine" | "inbox">("all");
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState(() => {
    if (
      initialFilters?.status &&
      Object.hasOwn(STATUS_LABELS, initialFilters.status)
    ) {
      return initialFilters.status;
    }
    if (initialFilters?.statusGroup === "active") return "ACTIVE";
    return "all";
  });
  const [overdueFilter, setOverdueFilter] = useState<
    "all" | "true" | "false"
  >(() =>
    initialFilters?.overdue === "true" || initialFilters?.overdue === "false"
      ? initialFilters.overdue
      : "all",
  );
  const [departmentIdFilter, setDepartmentIdFilter] = useState(
    initialFilters?.departmentId ?? "",
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [documentOptionsError, setDocumentOptionsError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<TaskForm>(INITIAL_FORM);
  const [sourceMode, setSourceMode] = useState<"document" | "upload">("document");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceFileError, setSourceFileError] = useState("");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "progress" | "comments" | "history">("overview");
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressContent, setProgressContent] = useState("");
  const [difficulties, setDifficulties] = useState("");
  const [proposedSolution, setProposedSolution] = useState("");
  const [comment, setComment] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [acceptNote, setAcceptNote] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewResult, setReviewResult] = useState("");
  const [reviewFile, setReviewFile] = useState<File | null>(null);
  const [delegateUserId, setDelegateUserId] = useState("");
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState("");
  const [showTaskAlerts, setShowTaskAlerts] = useState(false);
  const pendingAlertTaskId = useRef<string | null>(null);
  const [suppressTaskDetailDialog, setSuppressTaskDetailDialog] =
    useState(false);
  const [alertRecipientType, setAlertRecipientType] =
    useState<TaskAlertRecipientType>("RESPONSIBLE");
  const [alertMethod, setAlertMethod] = useState<TaskAlertMethod>("IN_APP");
  const [alertRecipientId, setAlertRecipientId] = useState("");
  const [alertRouteId, setAlertRouteId] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [alertSubmitting, setAlertSubmitting] = useState(false);
  const [alertHistory, setAlertHistory] = useState<TaskAlertHistory>({
    items: [],
    total: 0,
    sent: 0,
    failed: 0,
    pending: 0,
  });
  const [alertHistoryPage, setAlertHistoryPage] = useState(1);
  const [alertHistoryRefresh, setAlertHistoryRefresh] = useState(0);
  const [alertHistoryLoading, setAlertHistoryLoading] = useState(false);
  const [alertHistoryError, setAlertHistoryError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const query = buildTaskFilterQuery({
        status:
          statusFilter === "all" || statusFilter === "ACTIVE"
            ? undefined
            : statusFilter,
        overdue: overdueFilter,
        departmentId: departmentIdFilter,
      });
      const [allResult, mineResult, inboxResult] = await Promise.allSettled([
        apiRequest<unknown>(`/tasks${query}`),
        apiRequest<unknown>(`/tasks/my-tasks${query}`),
        apiRequest<unknown>("/tasks/workflow/my-inbox"),
      ]);
      const errors: string[] = [];
      if (allResult.status === "fulfilled") {
        setTasks(list(allResult.value, "nhiệm vụ").map(normalizeTask));
      } else {
        setTasks([]);
        errors.push(allResult.reason instanceof Error ? allResult.reason.message : "Không tải được danh sách công việc.");
      }
      if (mineResult.status === "fulfilled") {
        setMyTasks(list(mineResult.value, "công việc cá nhân").map(normalizeTask));
      } else {
        setMyTasks([]);
        errors.push(`Công việc cá nhân: ${mineResult.reason instanceof Error ? mineResult.reason.message : "không tải được."}`);
      }
      if (inboxResult.status === "fulfilled") {
        setInboxTasks(list(inboxResult.value, "hộp thư công việc").map(normalizeTask));
      } else {
        setInboxTasks([]);
        errors.push(`Hộp thư: ${inboxResult.reason instanceof Error ? inboxResult.reason.message : "không tải được."}`);
      }
      if (allResult.status === "rejected") setError(errors.join(" "));
      else if (errors.length) setNotice({ type: "error", text: errors.join(" ") });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không thể tải công việc.");
    } finally {
      setIsLoading(false);
    }
  }, [departmentIdFilter, overdueFilter, statusFilter]);

  const loadOptions = useCallback(async () => {
    setIsLoadingOptions(true);
    setOptionsError(null);
    setDocumentOptionsError(null);
    const [userResult, departmentResult, organizationResult, documentResult] = await Promise.allSettled([
      apiRequest<unknown>("/users"),
      apiRequest<unknown>("/departments"),
      apiRequest<unknown>("/organizations"),
      loadIncomingDocumentItems((page, limit) => apiRequest<unknown>(`/documents/inbox?page=${page}&limit=${limit}`)),
    ]);
    const failures: string[] = [];
    const applyOptions = (
      result: PromiseSettledResult<unknown>,
      label: string,
      kind: "user" | "department" | "organization" | "document",
      setter: (options: Option[]) => void,
    ) => {
      if (result.status === "rejected") {
        failures.push(`${label}: ${result.reason instanceof Error ? result.reason.message : "không tải được."}`);
        setter([]);
        return;
      }
      try {
        setter(list(result.value, label).map((item) => normalizeOption(item, kind)).filter((item): item is Option => Boolean(item)));
      } catch (loadError) {
        setter([]);
        failures.push(loadError instanceof Error ? loadError.message : `Không tải được ${label}.`);
      }
    };
    applyOptions(userResult, "người dùng", "user", setUsers);
    applyOptions(departmentResult, "phòng ban", "department", setDepartments);
    applyOptions(organizationResult, "cơ quan", "organization", setOrganizations);
    applyOptions(documentResult, "văn bản đến", "document", setDocuments);
    if (documentResult.status === "rejected") {
      setDocumentOptionsError(documentResult.reason instanceof Error ? documentResult.reason.message : "Không tải được văn bản đến.");
    }
    if (failures.length) setOptionsError(failures.join(" "));
    setIsLoadingOptions(false);
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      void loadTasks();
    });
  }, [loadTasks]);

  useEffect(() => {
    Promise.resolve().then(() => {
      void loadOptions();
    });
  }, [loadOptions]);

  const visibleTasks = useMemo(() => {
    const source = activeView === "inbox" ? inboxTasks : activeView === "mine" ? myTasks : tasks;
    if (activeView !== "all") {
      const enriched = source.map((task) => {
        const sharedTask = tasks.find((item) => item.id === task.id && item.isMultiDepartment);
        return sharedTask ? { ...sharedTask, ...task, isMultiDepartment: true, title: task.title === "Nhiệm vụ không có tiêu đề" ? sharedTask.title : task.title } : task;
      });
      const legacy = filterTasksByScope(enriched.filter((task) => !task.isMultiDepartment), user, activeView === "mine" ? "assigned" : scope);
      return [...legacy, ...enriched.filter((task) => task.isMultiDepartment)].map((task) => resolveTaskNames(task, users, departments));
    }
    const accessibleSharedIds = new Set([...inboxTasks, ...myTasks].map((task) => task.id));
    const scoped = filterTasksByScope(source, user, scope);
    return filterTasksByScope(
      source.map((task) => resolveTaskNames(task, users, departments)), user, scope,
    ).concat(source.filter((task) =>
      task.isMultiDepartment && !scoped.some((item) => item.id === task.id) &&
      (accessibleSharedIds.has(task.id) || task.assignedById === String(user?.id ?? "") || task.createdById === String(user?.id ?? "")),
    ).map((task) => resolveTaskNames(task, users, departments)));
  }, [activeView, departments, inboxTasks, myTasks, scope, tasks, user, users]);
  const filteredTasks = useMemo(() => {
    const search = keyword.trim().toLocaleLowerCase("vi-VN");
    return visibleTasks.filter((task) => {
      const matchesSearch =
        !search ||
        `${task.code} ${task.title} ${task.description} ${task.departmentName} ${task.organizationName} ${task.responsibleUserName}`
          .toLocaleLowerCase("vi-VN")
          .includes(search);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "ACTIVE" &&
          ["ASSIGNED", "IN_PROGRESS", "PENDING_REVIEW"].includes(
            task.status,
          )) ||
        (statusFilter !== "ACTIVE" && task.status === statusFilter);
      const taskIsOverdue = isTaskOverdue(task.dueDate, task.status);
      const matchesOverdue =
        overdueFilter === "all" ||
        (overdueFilter === "true" && taskIsOverdue) ||
        (overdueFilter === "false" && !taskIsOverdue);
      return matchesSearch && matchesStatus && matchesOverdue;
    });
  }, [
    keyword,
    overdueFilter,
    statusFilter,
    visibleTasks,
  ]);
  const pageCount = Math.max(1, Math.ceil(filteredTasks.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageTasks = filteredTasks.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const statusCounts = useMemo(
    () => ({
      total: visibleTasks.length,
      active: visibleTasks.filter((task) => ["ASSIGNED", "IN_PROGRESS", "PENDING_REVIEW"].includes(task.status)).length,
      overdue: visibleTasks.filter((task) =>
        isTaskOverdue(task.dueDate, task.status),
      ).length,
      completed: visibleTasks.filter((task) => task.status === "COMPLETED").length,
    }),
    [visibleTasks],
  );
  const userRoles = new Set(
    (user?.roles ?? []).map((role) =>
      (typeof role === "string" ? role : role?.name ?? "").trim().toUpperCase(),
    ),
  );
  const canChooseAnyDepartment =
    userRoles.has("ADMIN") || userRoles.has("LANH_DAO_CO_QUAN");
  const canChooseTaskRoute = userRoles.has("LANH_DAO_CO_QUAN");
  const routeDepartmentLeader = userRoles.has("LANH_DAO_PHONG") && !canChooseTaskRoute;
  const isDepartmentLeader =
    !canChooseAnyDepartment && userRoles.has("LANH_DAO_PHONG");
  const accountDepartment = departments.find((department) => {
    if (!user?.department) return false;
    if (typeof user.department === "string") {
      return department.id === user.department || department.name.trim().toLocaleLowerCase("vi-VN") ===
        user.department.trim().toLocaleLowerCase("vi-VN");
    }
    if (user.department.id !== undefined) {
      return department.id === String(user.department.id);
    }
    const departmentName =
      user.department.name ??
      user.department.departmentName ??
      user.department.department_name;
    return Boolean(
      departmentName &&
        department.name.trim().toLocaleLowerCase("vi-VN") ===
          departmentName.trim().toLocaleLowerCase("vi-VN"),
    );
  });
  const accountDepartmentId = text(
    user?.departmentId ?? user?.department_id ??
      (typeof user?.department === "object" ? user.department?.id : ""),
  ) || accountDepartment?.id || "";
  const routeSelection = selectTaskRoute(detail?.routes ?? [], {
    canChoose: canChooseTaskRoute,
    selectedRouteId,
    isDepartmentLeader: routeDepartmentLeader,
    departmentId: accountDepartmentId,
    userId: text(user?.id),
  });
  const effectiveRouteId = routeSelection.routeId;
  const automaticSelectedRoute = detail?.task.isMultiDepartment && !canChooseTaskRoute
    ? detail.routes.find((route) => text(route.id) === effectiveRouteId)
    : undefined;
  const automaticProgress = automaticSelectedRoute
    ? Number(read(automaticSelectedRoute, "progressPercent", "progress_percent"))
    : NaN;
  useEffect(() => {
    if (!Number.isFinite(automaticProgress)) return;
    const timer = window.setTimeout(() => setProgressPercent(automaticProgress), 0);
    return () => window.clearTimeout(timer);
  }, [automaticProgress, effectiveRouteId, detail?.task.id]);
  const accountOrganizationValue: unknown = user?.organization;
  const accountOrganizationRecord = record(accountOrganizationValue);
  const accountOrganizationId = text(
    accountOrganizationRecord?.id ??
      accountOrganizationRecord?.organizationId ??
      accountOrganizationRecord?.organization_id,
  );
  const accountOrganizationName = text(
    typeof accountOrganizationValue === "string"
      ? accountOrganizationValue
      : accountOrganizationRecord?.name ??
          accountOrganizationRecord?.organizationName ??
          accountOrganizationRecord?.organization_name,
  ).trim();
  const accountOrganization = organizations.find(
    (organization) =>
      organization.id === accountOrganizationId ||
      organization.id === accountOrganizationName ||
      (Boolean(accountOrganizationName) &&
        organization.name.trim().toLocaleLowerCase("vi-VN") ===
          accountOrganizationName.toLocaleLowerCase("vi-VN")),
  );
  const currentOrganizationId =
    accountOrganization?.id ||
    accountOrganizationId ||
    accountDepartment?.organizationId ||
    "";
  const currentOrganizationName =
    accountOrganization?.name ?? accountOrganizationName;
  const currentOrganizationDepartments = departments.filter(
    (department) =>
      Boolean(currentOrganizationId) &&
      department.organizationId === currentOrganizationId && department.isActive,
  );
  const targetDepartmentId = isDepartmentLeader
    ? accountDepartment?.id ?? ""
    : form.departmentId;
  const departmentUsers = users.filter((person) =>
    person.id !== String(user?.id ?? "") &&
      (isDepartmentLeader
        ? Boolean(targetDepartmentId) && person.departmentId === targetDepartmentId
        : !person.departmentId || person.departmentId === form.departmentId),
  );

  const openDetail = useCallback(async (task: Task, preserveTab = false) => {
    const resolvedTask = resolveTaskNames(task, users, departments);
    setSelectedTask(resolvedTask);
    setDetail(null);
    setDetailLoading(true);
    setDetailError(null);
    if (!preserveTab) setDetailTab("overview");
    if (!preserveTab) setSelectedRouteId("");
    if (!preserveTab) setProgressPercent(task.progress);
    setActionNote("");
    setAcceptNote("");
    setReviewComment("");
    setReviewResult("");
    setReviewFile(null);
    setDelegateUserId("");
    const prefix = `/tasks/${encodeURIComponent(task.id)}`;
    const endpoints = [
      `${prefix}`,
      `${prefix}/subtasks`,
      `${prefix}/assignments`,
      `${prefix}/progress`,
      `${prefix}/comments`,
      `${prefix}/history`,
      `${prefix}/routes`,
    ];
    const results = await Promise.allSettled(endpoints.map((path) => apiRequest<unknown>(path)));
    const names = ["chi tiết", "nhiệm vụ con", "phân công", "tiến độ", "trao đổi", "lịch sử", "luồng giao việc"];
    const partialErrors: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "rejected") partialErrors.push(`${names[index]}: ${result.reason instanceof Error ? result.reason.message : "không tải được."}`);
    });
    if (results[0].status === "fulfilled") {
      try {
        const routes =
          results[6].status === "fulfilled"
            ? asObjectList(results[6].value)
            : [];
        const latestRoute = [...routes].sort((left, right) => {
          const leftTime = Date.parse(
            text(read(left, "issuedAt", "issued_at")),
          );
          const rightTime = Date.parse(
            text(read(right, "issuedAt", "issued_at")),
          );
          return rightTime - leftTime;
        })[0];
        const routeIssuer = read(latestRoute ?? {}, "issuedBy", "issued_by");
        const routeAssigner = record(
          latestRoute?.issuedByUser ??
            latestRoute?.issued_by_user ??
            routeIssuer,
        );
        const routeAssignerId = text(
          (record(routeIssuer)?.id ?? routeIssuer) ??
            routeAssigner?.id,
        );
        const detailedTask = resolveTaskNames(
          normalizeTask(unwrap(results[0].value)),
          users,
          departments,
        );
        detailedTask.assignedByName ||= text(
          routeAssigner?.fullName ?? routeAssigner?.full_name ??
            routeAssigner?.name ?? latestRoute?.issuedByName ??
            latestRoute?.issued_by_name,
        ) || users.find((item) => item.id === routeAssignerId)?.name || "";
        setDetail({
          task: detailedTask,
          subtasks: results[1].status === "fulfilled" ? asObjectList(results[1].value) : [],
          assignments: results[2].status === "fulfilled" ? asObjectList(results[2].value) : [],
          progress: results[3].status === "fulfilled" ? asObjectList(results[3].value) : [],
          comments: results[4].status === "fulfilled" ? asObjectList(results[4].value) : [],
          history: results[5].status === "fulfilled" ? asObjectList(results[5].value) : [],
          routes,
        });
        setSelectedTask(detailedTask);
        if (!preserveTab) setProgressPercent(detailedTask.progress);
      } catch (loadError) {
        setDetailError(loadError instanceof Error ? loadError.message : "Không thể đọc chi tiết nhiệm vụ.");
      }
    } else {
      setDetailError(`Không thể tải thông tin chi tiết. ${partialErrors[0] ?? ""}`);
      setDetail({ task: resolvedTask, subtasks: [], assignments: [], progress: [], comments: [], history: [], routes: [] });
    }
    if (results[0].status === "fulfilled" && partialErrors.length) setDetailError(`Một số thông tin chưa tải được: ${partialErrors.join(" ")}`);
    setDetailLoading(false);
  }, [departments, users]);

  useEffect(() => {
    if (!taskId || isLoadingOptions) return;

    let active = true;
    const timeoutId = window.setTimeout(() => {
      setSelectedTask(null);
      setDetail(null);
      setDetailLoading(true);
      setDetailError(null);
      void apiRequest<unknown>(`/tasks/${encodeURIComponent(taskId)}`)
        .then((response) => {
          if (!active) return;
      return openDetail(normalizeTask(unwrap(response)));
        })
        .catch((requestError: unknown) => {
          if (!active) return;
          setDetailError(
            requestError instanceof Error
              ? requestError.message
              : "Không thể tải thông tin nhiệm vụ.",
          );
          setDetailLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [isLoadingOptions, openDetail, taskId]);

  const submitTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sourceFileError) return;
    if (!hasPermission("TASK_CREATE")) {
      setShowCreate(false);
      setNotice({
        type: "error",
        text: "Bạn không có quyền tạo công việc.",
      });
      return;
    }
    if (isDepartmentLeader && form.assignmentMode !== "multiple" && !targetDepartmentId) {
      setNotice({
        type: "error",
        text: "Không xác định được phòng ban của bạn để giao công việc.",
      });
      return;
    }
    if (!currentOrganizationId) {
      setNotice({
        type: "error",
        text: "Không xác định được cơ quan của tài khoản hiện tại.",
      });
      return;
    }
    const assignmentMode = isDepartmentLeader && form.assignmentMode !== "multiple" ? "direct" : form.assignmentMode;
    if (assignmentMode === "multiple" && !hasPermission("TASK_ASSIGN")) {
      setNotice({ type: "error", text: "Bạn cần quyền giao việc để giao nhiều phòng ban." });
      return;
    }
    if (!form.title.trim() || !form.dueDate || (assignmentMode === "multiple" ? !form.departmentIds.length : !targetDepartmentId)) {
      setNotice({ type: "error", text: "Vui lòng nhập tiêu đề, phòng ban và hạn xử lý." });
      return;
    }
    const sharedAssignment = assignmentMode === "multiple"
      ? departmentAssignment(form.departmentIds, form.mainDepartmentId)
      : null;
    if (sharedAssignment && "error" in sharedAssignment) {
      setNotice({ type: "error", text: sharedAssignment.error });
      return;
    }
    if (assignmentMode === "direct" && !form.assigneeId) {
      setNotice({ type: "error", text: "Vui lòng chọn chuyên viên nhận việc." });
      return;
    }
    if (assignmentMode === "direct" && form.assigneeId === String(user?.id ?? "")) {
      setNotice({ type: "error", text: "Bạn không thể giao công việc cho chính mình." });
      return;
    }
    if (
      isDepartmentLeader && assignmentMode === "direct" &&
      !departmentUsers.some((person) => person.id === form.assigneeId)
    ) {
      setNotice({
        type: "error",
        text: "Chuyên viên nhận việc phải thuộc phòng ban của bạn.",
      });
      return;
    }
    const targetDepartment = departments.find(
      (item) => item.id === targetDepartmentId,
    );
    if (assignmentMode === "multiple"
      ? form.departmentIds.some((id) => !currentOrganizationDepartments.some((department) => department.id === id))
      : !targetDepartment || targetDepartment.organizationId !== currentOrganizationId) {
      setNotice({
        type: "error",
        text: "Phòng ban nhận việc phải thuộc cơ quan của tài khoản hiện tại.",
      });
      return;
    }
    setIsSaving(true);
    setNotice(null);
    let createdTaskId = "";
    try {
      const created = await apiRequest<unknown>("/tasks", {
        method: "POST",
        body: taskCreateBody({
          title: form.title.trim(),
          description: form.description.trim(),
          documentId: form.documentId || null,
          organizationId: currentOrganizationId,
          startDate: form.startDate || null,
          dueDate: form.dueDate,
          priority: TASK_PRIORITY_VALUES[form.priority] ?? 2,
          isImportant: form.isImportant,
          isConfidential: form.isConfidential,
          ...sharedAssignment,
        }, sourceFile),
      });
      const createdRecord = record(unwrap(created));
      const id = createdRecord?.id;
      if (typeof id !== "string" && typeof id !== "number") {
        throw new Error("API đã nhận tạo công việc nhưng không trả về mã công việc.");
      }
      createdTaskId = String(id);
      if (assignmentMode !== "multiple") {
        await apiRequest<unknown>(`/tasks/${encodeURIComponent(createdTaskId)}/route`, {
          method: "POST",
          body: JSON.stringify({
            routeType: assignmentMode === "direct" ? "DIRECT" : "DEPARTMENT",
            departmentId: targetDepartmentId,
            ...(assignmentMode === "direct" ? { assigneeId: form.assigneeId } : {}),
            note: assignmentMode === "direct" ? "Giao trực tiếp cho chuyên viên." : null,
          }),
        });
      }
      setShowCreate(false);
      setForm(INITIAL_FORM);
      setSourceMode("document");
      setSourceFile(null);
      setSourceFileError("");
      const withoutLeaders = Array.isArray(createdRecord?.departmentsWithoutLeaders) ? createdRecord.departmentsWithoutLeaders : [];
      const missingNames = withoutLeaders.map((entry) => {
        const item = record(entry);
        const id = text(item?.id ?? item?.departmentId ?? item?.department_id ?? entry);
        return text(item?.name ?? item?.departmentName ?? item?.department_name) || departments.find((department) => department.id === id)?.name || id;
      }).filter(Boolean);
      setNotice(withoutLeaders.length
        ? { type: "error", text: `Đã giao công việc, nhưng các phòng sau chưa có lãnh đạo đủ điều kiện nhận thông báo: ${missingNames.join(", ") || "không xác định"}.` }
        : { type: "success", text: assignmentMode === "direct" ? "Đã tạo và giao trực tiếp công việc." : "Đã tạo công việc và chuyển đến phòng ban." });
      setActiveView("all");
      await loadTasks();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Không thể tạo công việc.";
      if (createdTaskId) {
        await loadTasks();
      }
      setNotice({
        type: "error",
        text: createdTaskId
          ? `Công việc ${createdTaskId} đã được tạo nhưng chưa hoàn tất giao việc: ${message}`
          : message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const runTaskAction = async (actionName: string, path: string, payload: Record<string, unknown> | FormData, successText: string) => {
    if (!selectedTask) return false;
    const routeAction = ["accept", "delegate", "progress", "submit-review", "review"].includes(actionName);
    if (selectedTask.isMultiDepartment && routeAction) {
      if (!effectiveRouteId || !detail?.routes.some((route) => text(route.id) === effectiveRouteId)) {
        setNotice({ type: "error", text: "Không xác định được phòng ban để thực hiện thao tác." });
        return false;
      }
      if (payload instanceof FormData) payload.set("routeId", effectiveRouteId);
      else payload = { ...payload, routeId: effectiveRouteId };
    }
    setActiveAction(actionName);
    setNotice(null);
    try {
      await apiRequest<unknown>(path, {
        method: "POST",
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      });
      setNotice({ type: "success", text: successText });
      await Promise.all([loadTasks(), openDetail(selectedTask, true)]);
      return true;
    } catch (requestError) {
      setNotice({ type: "error", text: requestError instanceof Error ? requestError.message : "Không thể thực hiện thao tác." });
      return false;
    } finally {
      setActiveAction(null);
    }
  };

  const sendReminder = async () => {
    if (!selectedTask || activeAction) return;
    if (selectedTask.isMultiDepartment && !effectiveRouteId) {
      setNotice({ type: "error", text: "Không xác định được phòng ban cần nhắc việc." });
      return;
    }
    setActiveAction("remind");
    setNotice(null);
    try {
      const result = await apiRequest<{ sent: boolean }>(
        `/tasks/${encodeURIComponent(selectedTask.id)}/remind${selectedTask.isMultiDepartment ? `?routeId=${encodeURIComponent(effectiveRouteId)}` : ""}`,
        { method: "POST" },
      );
      if (!result?.sent) {
        throw new Error("Máy chủ chưa xác nhận yêu cầu gửi email.");
      }
      setNotice({ type: "success", text: "Đã gửi thông báo đến email chuyên viên." });
    } catch (requestError) {
      setNotice({
        type: "error",
        text: requestError instanceof Error ? requestError.message : "Không thể gửi cảnh báo qua email.",
      });
    } finally {
      setActiveAction(null);
    }
  };

  const submitProgress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask || !progressContent.trim()) {
      setNotice({ type: "error", text: "Vui lòng nhập nội dung cập nhật tiến độ." });
      return;
    }
    void runTaskAction(
      "progress",
      `/tasks/${encodeURIComponent(selectedTask.id)}/progress`,
      {
        progressPercent,
        content: progressContent.trim(),
        difficulties: difficulties.trim() || null,
        proposedSolution: proposedSolution.trim() || null,
      },
      "Đã cập nhật tiến độ công việc.",
    ).then((success) => {
      if (success) {
        setProgressContent("");
        setDifficulties("");
        setProposedSolution("");
      }
    });
  };

  const submitComment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask || !comment.trim()) return;
    void runTaskAction("comment", `/tasks/${encodeURIComponent(selectedTask.id)}/comments`, { content: comment.trim() }, "Đã gửi trao đổi.").then(() => setComment(""));
  };

  const selectSourceFile = (file: File | null) => {
    setSourceFile(null);
    if (!file) {
      setSourceFileError("");
      return;
    }
    const fileError = taskFileError(file);
    if (fileError === "type") {
      setSourceFileError("Tệp nguồn phải có định dạng PDF, PNG, JPG, DOC, DOCX, XLS hoặc XLSX.");
    } else if (fileError === "size") {
      setSourceFileError("Tệp nguồn không được vượt quá 25 MB.");
    } else {
      setSourceFileError("");
      setSourceFile(file);
    }
  };

  const selectReviewFile = (file: File | null) => {
    if (!file) {
      setReviewFile(null);
      return;
    }
    const fileError = taskFileError(file);
    if (fileError === "type") {
      setReviewFile(null);
      setNotice({ type: "error", text: "Tệp kết quả phải có định dạng PDF, PNG, JPG, DOC, DOCX, XLS hoặc XLSX." });
      return;
    }
    if (fileError === "size") {
      setReviewFile(null);
      setNotice({ type: "error", text: "Tệp kết quả không được vượt quá 25 MB." });
      return;
    }
    setNotice(null);
    setReviewFile(file);
  };

  const submitReviewResult = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask || !reviewResult.trim()) {
      setNotice({ type: "error", text: "Vui lòng nhập kết quả trước khi trình duyệt." });
      return;
    }
    const formData = new FormData();
    formData.append("result", reviewResult.trim());
    if (reviewFile) formData.append("file", reviewFile);
    void runTaskAction("submit-review", `/tasks/${encodeURIComponent(selectedTask.id)}/submit-review`, formData, "Đã trình kết quả để lãnh đạo phê duyệt.").then((success) => {
      if (success) {
        setReviewResult("");
        setReviewFile(null);
      }
    });
  };

  const submitReview = (decision: "APPROVE" | "REJECT") => {
    if (!selectedTask || !reviewComment.trim()) {
      setNotice({ type: "error", text: "Vui lòng nhập nhận xét phê duyệt hoặc lý do trả lại." });
      return;
    }
    void runTaskAction(
      "review",
      `/tasks/${encodeURIComponent(selectedTask.id)}/review`,
      { decision, comment: reviewComment.trim() },
      decision === "APPROVE" ? "Đã phê duyệt kết quả công việc." : "Đã từ chối công việc.",
    ).then((success) => { if (success) setReviewComment(""); });
  };

  const deleteTask = async (task: Task) => {
    if (!hasPermission("TASK_DELETE") || deletingTaskId) return;
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa công việc "${task.title}"? Thao tác này cũng có thể xóa các nhiệm vụ con và không thể hoàn tác.`,
    );
    if (!confirmed) return;

    setDeletingTaskId(task.id);
    setNotice(null);
    try {
      await apiRequest<unknown>(`/tasks/${encodeURIComponent(task.id)}`, {
        method: "DELETE",
      });
      setTasks((current) => current.filter((item) => item.id !== task.id));
      setMyTasks((current) => current.filter((item) => item.id !== task.id));
      setInboxTasks((current) => current.filter((item) => item.id !== task.id));
      if (selectedTask?.id === task.id) {
        setSelectedTask(null);
        setDetail(null);
      }
      setNotice({ type: "success", text: `Đã xóa công việc "${task.title}".` });
    } catch (requestError) {
      setNotice({
        type: "error",
        text:
          requestError instanceof Error
            ? requestError.message
            : "Không thể xóa công việc.",
      });
    } finally {
      setDeletingTaskId(null);
    }
  };

  const taskRoute = detail?.task.isMultiDepartment
    ? detail.routes.find((route) => text(route.id) === effectiveRouteId) ?? null
    : currentTaskRoute(detail?.routes ?? []);
  const selectedDepartmentId = text(taskRoute && read(taskRoute, "departmentId", "department_id"));
  const filteredSpecialists = users.filter((person) => {
    if (canChooseTaskRoute) {
      const departmentId = detail?.task.isMultiDepartment
        ? selectedDepartmentId
        : detail?.task.departmentId || selectedDepartmentId;
      return Boolean(departmentId) && person.departmentId === departmentId &&
        person.id !== String(user?.id ?? "");
    }
    return detail?.task.isMultiDepartment
      ? person.departmentId === selectedDepartmentId
      : !person.departmentId || person.departmentId === (detail?.task.departmentId ?? selectedTask?.departmentId);
  });
  const activeTaskAssignments =
    detail?.assignments.filter(
      (item) => item.isActive !== false && item.is_active !== false,
    ) ?? [];
  const currentResponsibleAssignment = detail
    ? activeTaskAssignments.find(
        (item) =>
          assignmentUserId(item) === detail.task.responsibleUserId ||
          text(item.assignmentType ?? item.assignment_type).toUpperCase() ===
            "MAIN",
      )
    : undefined;
  const responsibleUserId = detail?.task.isMultiDepartment
    ? routeResponsibleUserId(taskRoute)
    : detail?.task.responsibleUserId ||
    (currentResponsibleAssignment
      ? assignmentUserId(currentResponsibleAssignment)
      : "");
  const responsibleUserName =
    (!detail?.task.isMultiDepartment ? detail?.task.responsibleUserName : "") ||
    users.find((person) => person.id === responsibleUserId)?.name ||
    (!detail?.task.isMultiDepartment && currentResponsibleAssignment
      ? assignmentUserName(currentResponsibleAssignment, users)
      : "");
  const detailDeadlineReminder = detail
    ? deadlineReminder(detail.task)
    : null;
  const taskRouteType = text(
    taskRoute ? read(taskRoute, "routeType", "route_type") : "",
  ).toUpperCase();
  const taskRouteStatus = text(
    taskRoute ? read(taskRoute, "routeStatus", "route_status") : "",
  ).toUpperCase();
  const workStatus = detail?.task.isMultiDepartment
    ? text(taskRoute && read(taskRoute, "workStatus", "work_status")).toUpperCase()
    : detail?.task.status ?? "";
  const routeIssuer = taskRoute && read(taskRoute, "issuedBy", "issued_by");
  const isAssigningUser = Boolean(user?.id && (detail?.task.assignedById === String(user.id) || text(record(routeIssuer)?.id ?? routeIssuer) === String(user.id)));
  const isIssuer = isAssigningUser || Boolean(user?.id && detail?.task.createdById === String(user.id));
  const isResponsible = Boolean(user?.id && responsibleUserId === String(user.id));
  const canRemind = canSendTaskReminder(hasPermission("TASK_SEND_NOTI"), userRoles, isAssigningUser);
  const canSendAlerts = canSendTaskAlerts(userRoles, user?.isActive, user?.isLocked);
  const reminderTargetMissing = Boolean(detail?.task.isMultiDepartment && (!taskRoute || !responsibleUserId));
  const selectedTaskPath = selectedTask ? `/tasks/${encodeURIComponent(selectedTask.id)}` : "";
  const eligibleAlertRoutes = detail?.task.isMultiDepartment
    ? detail.routes.filter((route) =>
        ["PENDING", "ACCEPTED"].includes(
          text(read(route, "routeStatus", "route_status")).toUpperCase(),
        ),
      )
    : [];
  const alertRoute =
    eligibleAlertRoutes.find((route) => text(route.id) === alertRouteId) ?? null;
  const alertDepartmentId = detail?.task.isMultiDepartment
    ? text(alertRoute && read(alertRoute, "departmentId", "department_id"))
    : detail?.task.departmentId ?? "";
  const alertResponsibleUserId = detail?.task.isMultiDepartment
    ? routeResponsibleUserId(alertRoute)
    : responsibleUserId;
  const alertResponsibleAssignment = detail?.assignments.find(
    (assignment) => assignmentUserId(assignment) === alertResponsibleUserId,
  );
  const embeddedAlertRecipient = record(
    alertRoute?.responsibleUser ??
      alertRoute?.responsible_user ??
      alertResponsibleAssignment?.user,
  );
  const taskResponsibleOption = alertResponsibleUserId
    ? normalizeOption(
        {
          ...embeddedAlertRecipient,
          id: alertResponsibleUserId,
          fullName:
            embeddedAlertRecipient?.fullName ??
            embeddedAlertRecipient?.full_name ??
            embeddedAlertRecipient?.name ??
            (detail?.task.isMultiDepartment
              ? alertRoute?.responsibleUserName ??
                alertRoute?.responsible_user_name
              : detail?.task.responsibleUserName) ??
            alertResponsibleUserId,
          departmentId:
            embeddedAlertRecipient?.departmentId ??
            embeddedAlertRecipient?.department_id ??
            alertDepartmentId,
          isActive:
            embeddedAlertRecipient?.isActive ??
            embeddedAlertRecipient?.is_active ??
            true,
          isLocked:
            embeddedAlertRecipient?.isLocked ??
            embeddedAlertRecipient?.is_locked ??
            false,
        },
        "user",
      )
    : null;
  const alertRecipientUsers = taskResponsibleOption
    ? users.some((person) => person.id === taskResponsibleOption.id)
      ? users.map((person) =>
          person.id === taskResponsibleOption.id
            ? {
                ...taskResponsibleOption,
                ...person,
                departmentId: person.departmentId || taskResponsibleOption.departmentId,
                email: person.email || taskResponsibleOption.email,
                roles: person.roles?.length
                  ? person.roles
                  : taskResponsibleOption.roles,
              }
            : person,
        )
      : [...users, taskResponsibleOption]
    : users;
  const alertRecipients = getTaskAlertRecipients(alertRecipientUsers, {
    recipientType: alertRecipientType,
    responsibleUserId: alertResponsibleUserId,
    departmentId: alertDepartmentId,
    senderRoles: userRoles,
  });
  const selectedAlertRecipient = alertRecipients.find(
    (person) => person.id === alertRecipientId,
  );
  const alertHistoryPageCount = Math.max(1, Math.ceil(alertHistory.total / 5));

  useEffect(() => {
    if (!showTaskAlerts || !selectedTask || !canSendAlerts) return;
    let active = true;
    void apiRequest<unknown>(
      `/tasks/${encodeURIComponent(selectedTask.id)}/alerts?page=${alertHistoryPage}&limit=5`,
    )
      .then((response) => {
        const payload = record(unwrap(response));
        if (!payload || !Array.isArray(payload.items)) {
          throw new Error("API không trả về lịch sử cảnh báo hợp lệ.");
        }
        if (!active) return;
        const count = (key: string) => {
          const value = Number(payload[key]);
          return Number.isFinite(value) && value >= 0 ? value : 0;
        };
        setAlertHistory({
          items: payload.items.map(record).filter(
            (item): item is Record<string, unknown> => Boolean(item),
          ),
          total: count("total"),
          sent: count("sent"),
          failed: count("failed"),
          pending: count("pending"),
        });
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setAlertHistoryError(
          requestError instanceof Error
            ? requestError.message
            : "Không thể tải lịch sử cảnh báo.",
        );
      })
      .finally(() => {
        if (active) setAlertHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    alertHistoryPage,
    alertHistoryRefresh,
    canSendAlerts,
    selectedTask,
    showTaskAlerts,
  ]);

  const openTaskAlerts = () => {
    const initialRoute = eligibleAlertRoutes.find(
      (route) => text(route.id) === effectiveRouteId,
    ) ?? eligibleAlertRoutes[0];
    const mainAssignment = activeTaskAssignments.find(
      (assignment) =>
        text(
          assignment.assignmentType ??
            assignment.assignment_type ??
            assignment.role,
        ).toUpperCase() === "MAIN",
    );
    setAlertRouteId(text(initialRoute?.id));
    setAlertRecipientType("RESPONSIBLE");
    setAlertMethod("IN_APP");
    const initialResponsibleId = detail?.task.isMultiDepartment
      ? routeResponsibleUserId(initialRoute ?? null)
      : responsibleUserId ||
        (mainAssignment ? assignmentUserId(mainAssignment) : "");
    setAlertRecipientId(initialResponsibleId);
    setAlertMessage(
      `Đề nghị khẩn trương xử lý công việc: ${detail?.task.title ?? selectedTask?.title ?? ""}`,
    );
    setAlertHistoryPage(1);
    setAlertHistory({ items: [], total: 0, sent: 0, failed: 0, pending: 0 });
    setAlertHistoryLoading(true);
    setAlertHistoryError(null);
    setShowTaskAlerts(true);
  };

  useEffect(() => {
    if (
      !pendingAlertTaskId.current ||
      detail?.task.id !== pendingAlertTaskId.current
    ) {
      return;
    }
    pendingAlertTaskId.current = null;
    const timeoutId = window.setTimeout(() => {
      const eligibleRoutes = detail.task.isMultiDepartment
        ? detail.routes.filter((route) =>
            ["PENDING", "ACCEPTED"].includes(
              text(read(route, "routeStatus", "route_status")).toUpperCase(),
            ),
          )
        : [];
      const initialRoute = eligibleRoutes.find(
        (route) => text(route.id) === selectedRouteId,
      ) ?? eligibleRoutes.find(
        (route) =>
          text(read(route, "departmentId", "department_id")) ===
          accountDepartmentId,
      ) ?? eligibleRoutes[0];
      setAlertRouteId(text(initialRoute?.id));
      setAlertRecipientType("RESPONSIBLE");
      setAlertMethod("IN_APP");
      const mainAssignment = detail.assignments.find(
        (assignment) =>
          text(
            assignment.assignmentType ??
              assignment.assignment_type ??
              assignment.role,
          ).toUpperCase() === "MAIN",
      );
      const initialResponsibleId = detail.task.isMultiDepartment
        ? routeResponsibleUserId(initialRoute ?? null)
        : detail.task.responsibleUserId ||
          (mainAssignment ? assignmentUserId(mainAssignment) : "");
      setAlertRecipientId(initialResponsibleId);
      setAlertMessage(`Đề nghị khẩn trương xử lý công việc: ${detail.task.title}`);
      setAlertHistoryPage(1);
      setAlertHistory({ items: [], total: 0, sent: 0, failed: 0, pending: 0 });
      setAlertHistoryLoading(true);
      setAlertHistoryError(null);
      setShowTaskAlerts(true);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [accountDepartmentId, detail, selectedRouteId]);

  const submitTaskAlert = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask || !detail || !selectedAlertRecipient || alertSubmitting) return;
    if (detail.task.isMultiDepartment && !alertRoute) {
      setNotice({ type: "error", text: "Vui lòng chọn tuyến đang chờ hoặc đã tiếp nhận." });
      return;
    }
    if (alertMethod === "EMAIL" && !selectedAlertRecipient.email?.trim()) {
      setNotice({ type: "error", text: "Tài khoản này chưa có địa chỉ email." });
      return;
    }

    setAlertSubmitting(true);
    setNotice(null);
    try {
      const response = await apiRequest<unknown>(
        `/tasks/${encodeURIComponent(selectedTask.id)}/alerts`,
        {
          method: "POST",
          body: JSON.stringify({
            recipientId: selectedAlertRecipient.id,
            recipientType: alertRecipientType,
            method: alertMethod,
            message: alertMessage.trim(),
            ...(detail.task.isMultiDepartment ? { routeId: alertRouteId } : {}),
          }),
        },
      );
      const incrementAlertCount = (current: Task[]) =>
        current.map((task) =>
          task.id === selectedTask.id
            ? { ...task, alertCount: task.alertCount + 1 }
            : task,
        );
      setTasks(incrementAlertCount);
      setMyTasks(incrementAlertCount);
      setInboxTasks(incrementAlertCount);
      const responseRecord = record(unwrap(response));
      const alertRecord = record(responseRecord?.alert);
      const status = text(responseRecord?.status ?? alertRecord?.status).toUpperCase();
      if (status === "PENDING") {
        setNotice({
          type: "success",
          text: "Cảnh báo đã được ghi nhận nhưng trạng thái gửi đang chờ xác nhận. Vui lòng kiểm tra lịch sử trước khi gửi lại.",
        });
      } else if (status === "FAILED") {
        setNotice({
          type: "error",
          text: "Cảnh báo đã được ghi nhận nhưng lần gửi này thất bại. Kiểm tra lịch sử trước khi thử lại.",
        });
      } else {
        setNotice({ type: "success", text: "Đã gửi cảnh báo đến tài khoản được chọn." });
      }
      setAlertHistoryLoading(true);
      setAlertHistoryError(null);
      setAlertHistoryRefresh((current) => current + 1);
    } catch (requestError) {
      setNotice({
        type: "error",
        text: requestError instanceof Error
          ? requestError.message
          : "Không thể gửi cảnh báo.",
      });
    } finally {
      setAlertSubmitting(false);
    }
  };

  const closeTaskAlerts = () => {
    setShowTaskAlerts(false);
    if (!taskId && suppressTaskDetailDialog) {
      setSuppressTaskDetailDialog(false);
      setSelectedTask(null);
      setDetail(null);
      setDetailLoading(false);
    }
  };

  const applySummaryFilter = (filter: TaskSummaryFilter) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("status");
    params.delete("statusGroup");
    params.delete("overdue");

    if (filter === "active") {
      params.set("statusGroup", "active");
      setStatusFilter("ACTIVE");
    } else if (filter === "overdue") {
      params.set("overdue", "true");
      setStatusFilter("all");
    } else if (filter === "completed") {
      params.set("status", "COMPLETED");
      setStatusFilter("COMPLETED");
    } else {
      setStatusFilter("all");
    }

    setOverdueFilter(filter === "overdue" ? "true" : "all");
    setPage(1);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const isSummaryFilterActive = (filter: TaskSummaryFilter) => {
    if (filter === "active") return statusFilter === "ACTIVE";
    if (filter === "overdue") return overdueFilter === "true";
    if (filter === "completed") return statusFilter === "COMPLETED";
    return statusFilter === "all" && overdueFilter === "all";
  };

  const exportTasks = async () => {
    setIsExporting(true);
    setNotice(null);
    try {
      const tasksWithSources: Task[] = [];
      for (let index = 0; index < filteredTasks.length; index += 10) {
        const batch = filteredTasks.slice(index, index + 10);
        const resolved = await Promise.all(batch.map(async (task) => {
          if (task.documentId || task.sourceFile) return task;
          try {
            return normalizeTask(unwrap(await apiRequest<unknown>(
              `/tasks/${encodeURIComponent(task.id)}`,
            )));
          } catch (detailError) {
            throw new Error(
              `Không thể tải văn bản nguồn của "${task.title}": ${detailError instanceof Error ? detailError.message : "Vui lòng thử lại."}`,
            );
          }
        }));
        tasksWithSources.push(...resolved);
      }
      const rows = filteredTasks.map((task, index) => ({
        title: task.title,
        priority: priorityLabel(task.priority),
        important: task.isImportant ? "Có" : "Không",
        confidential: task.isConfidential ? "Có" : "Không",
        responsible: task.isMultiDepartment ? "Theo từng phòng" : task.responsibleUserName || "Chưa phân công",
        department: task.isMultiDepartment ? "Nhiều phòng ban" : task.departmentName || "Chưa có phòng ban",
        dueDate: displayDate(task.dueDate),
        deadline: isTaskOverdue(task.dueDate, task.status) ? "Quá hạn" : deadlineReminder(task)?.label ?? "",
        status: STATUS_LABELS[task.status],
        sourceFileUrl: taskSourceFileUrl(tasksWithSources[index]),
      }));
      const buffer = await createTaskExcel(rows);
      const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = taskExcelFileName(new Date());
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (exportError) {
      setNotice({
        type: "error",
        text: exportError instanceof Error
          ? `Không thể xuất Excel: ${exportError.message}`
          : "Không thể xuất Excel. Vui lòng thử lại.",
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div role="status" className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${selectedTask ? "fixed right-4 top-4 z-[100] w-[calc(100%-2rem)] max-w-md shadow-2xl" : ""} ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
          {notice.type === "success" ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
          <span className="flex-1">{notice.text}</span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setNotice(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {!taskId && (
        <>
      <section className="rounded-2xl bg-gradient-to-br from-[#0e3060] via-[#124987] to-[#2775c7] p-3 text-white shadow-lg sm:p-4">
        <div className={`grid grid-cols-2 gap-2 ${hasPermission("TASK_CREATE") ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
          {[
            { label: "Tổng công việc", value: statusCounts.total, icon: ClipboardList, filter: "all" as const },
            { label: "Đang xử lý", value: statusCounts.active, icon: Clock3, filter: "active" as const },
            { label: "Quá hạn", value: statusCounts.overdue, icon: AlertTriangle, filter: "overdue" as const },
            { label: "Hoàn thành", value: statusCounts.completed, icon: CheckCircle2, filter: "completed" as const },
          ].map(({ label, value, icon: Icon, filter }) => (
            <button
              key={label}
              type="button"
              onClick={() => applySummaryFilter(filter)}
              aria-pressed={isSummaryFilterActive(filter)}
              className={`w-full rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                isSummaryFilterActive(filter)
                  ? "border-white/60 bg-white/25 ring-2 ring-white/25"
                  : "border-white/15 bg-white/10 hover:bg-white/20"
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] text-blue-100"><span className="truncate">{label}</span><Icon className="h-3.5 w-3.5 shrink-0" /></div>
              <div className="mt-0.5 text-xl font-bold">{value}</div>
            </button>
          ))}
          {hasPermission("TASK_CREATE") && (
            <button
              type="button"
              className="inline-flex min-h-[60px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-2 text-xs font-bold text-blue-800 hover:bg-blue-50 sm:gap-2 sm:px-3 xl:text-sm"
              onClick={() => {
                setNotice(null);
                setForm(!canChooseAnyDepartment && !isDepartmentLeader && hasPermission("TASK_ASSIGN") ? { ...INITIAL_FORM, assignmentMode: "multiple" } : INITIAL_FORM);
                setSourceMode("document");
                setSourceFile(null);
                setSourceFileError("");
                setShowCreate(true);
              }}
            >
              <Plus className="h-4 w-4 shrink-0" />
              TẠO CÔNG VIỆC
            </button>
          )}
        </div>
      </section>

      {optionsError && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{optionsError}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Danh sách công việc</h3>
            <p className="mt-1 text-sm text-slate-500">{filteredTasks.length} kết quả</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { value: "all", label: "Toàn bộ", icon: ClipboardList },
              { value: "mine", label: "Của tôi", icon: UserRound },
              { value: "inbox", label: `Hộp thư${inboxTasks.length ? ` (${inboxTasks.length})` : ""}`, icon: Inbox },
            ].map(({ value, label, icon: Icon }) => (
              <button key={value} type="button" onClick={() => { setActiveView(value as typeof activeView); setPage(1); }} className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${activeView === value ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void exportTasks()}
              disabled={isLoading || isExporting || filteredTasks.length === 0}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isExporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Xuất Excel
            </button>
          </div>
        </div>
        <div className="grid gap-2 border-b border-slate-100 py-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className={`${inputClass} pl-9`} type="search" value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1); }} placeholder="Tìm tiêu đề, người phụ trách..." aria-label="Tìm công việc" />
          </label>
          <select className={inputClass} value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} aria-label="Lọc trạng thái">
            <option value="all">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang xử lý</option>
            {Object.entries(STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
          <select
            className={inputClass}
            value={departmentIdFilter}
            onChange={(event) => {
              setDepartmentIdFilter(event.target.value);
              setPage(1);
            }}
            aria-label="Lọc phòng ban"
          >
            <option value="">Mọi phòng ban</option>
            {departmentIdFilter &&
              !departments.some(({ id }) => id === departmentIdFilter) && (
                <option value={departmentIdFilter}>
                  {departmentIdFilter}
                </option>
              )}
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            value={overdueFilter}
            onChange={(event) => {
              setOverdueFilter(
                event.target.value as "all" | "true" | "false",
              );
              setPage(1);
            }}
            aria-label="Lọc hạn xử lý"
          >
            <option value="all">Mọi tình trạng hạn</option>
            <option value="true">Quá hạn</option>
            <option value="false">Chưa quá hạn</option>
          </select>
        </div>
        {error && <div className="my-4 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="h-5 w-5 shrink-0" /><span className="flex-1">{error}</span><button type="button" className="font-semibold underline" onClick={() => void loadTasks()}>Thử lại</button></div>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500"><tr className="border-b border-slate-100"><th className="py-2.5 pr-4">Công việc</th><th className="px-4 py-2.5">Người phụ trách</th><th className="px-4 py-2.5">Hạn xử lý</th><th className="px-4 py-2.5">Trạng thái</th><th className="py-2.5 pl-4 text-right">Hành động</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? <tr><td colSpan={5} className="py-8 text-center text-slate-500"><LoaderCircle className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-600" />Đang tải công việc...</td></tr> : pageTasks.length ? pageTasks.map((task, index) => {
                const reminder = deadlineReminder(task);
                return (
                <tr key={`${task.id}-${index}`} className="cursor-pointer hover:bg-slate-50" onClick={() => router.push(`/quan-tri/cong-viec/nhiem-vu/${encodeURIComponent(task.id)}`)}>
                  <td className="md:w-[420px] md:min-w-[420px] md:max-w-[420px] py-2.5 pr-4">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-xl bg-blue-50 p-2 text-blue-700">
                        <ClipboardList className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-400">
                          <span className={`rounded-full px-2 py-0.5 ${task.priority === "urgent" ? "bg-rose-50 text-rose-700" : task.priority === "high" ? "bg-orange-50 text-orange-700" : "bg-slate-100 text-slate-600"}`}>Ưu tiên:&nbsp;{priorityLabel(task.priority)}</span>
                            {task.isImportant && <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />}
                            {task.isConfidential && <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />}
                          </div>
                        <div className="mt-1 font-semibold text-slate-900">{task.title}</div>
                        
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {task.isMultiDepartment ? "Theo từng phòng" : task.responsibleUserName || "Chưa phân công"}
                    <div className="mt-1 text-xs text-slate-500">{task.isMultiDepartment ? "Nhiều phòng ban" : task.departmentName || "Chưa có phòng ban"}{task.organizationName ? ` · ${task.organizationName}` : ""}</div>
                  </td>
                  <td className={`px-4 py-2.5 ${isTaskOverdue(task.dueDate, task.status) ? "font-semibold text-rose-700" : "text-slate-600"}`}>
                    <div className="flex flex-col items-start gap-1">
                      <span>
                      {displayDate(task.dueDate)}
                      </span>
                      {reminder && (
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${reminder.tone}`}>
                          {reminder.label}
                        </span>
                      )}
                      {isTaskOverdue(task.dueDate, task.status) && (
                        <span className="text-xs">Quá hạn</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(task.status)}`}>{STATUS_LABELS[task.status]}</span></td>
                  <td className="pl-4 py-2.5 text-right">
                    {canSendAlerts && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSuppressTaskDetailDialog(true);
                          pendingAlertTaskId.current = task.id;
                          void openDetail(task);
                        }}
                        disabled={Boolean(activeAction) || alertSubmitting}
                        className="mr-1 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                        aria-label={`Gửi cảnh báo cho ${task.title}; đã gửi ${task.alertCount} lần`}
                        title={task.alertCount ? `Đã gửi ${task.alertCount} lần cảnh báo` : "Gửi cảnh báo"}
                      >
                        {task.alertCount > 0 ? (
                          <span className="inline-flex min-w-6 items-center justify-center rounded-md bg-blue-700 px-2 py-0.5 text-sm font-extrabold leading-none text-white shadow-sm">
                            {task.alertCount}
                          </span>
                        ) : (
                          <ShieldAlert className="h-4 w-4" />
                        )}
                        <span>GỬI CẢNH BÁO</span>
                      </button>
                    )}
                    {hasPermission("TASK_DELETE") && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          void deleteTask(task);
                        }}
                        disabled={deletingTaskId === task.id}
                        className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        aria-label={`Xóa ${task.title}`}
                        title="Xóa công việc"
                      >
                        {deletingTaskId === task.id ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </td>
                </tr>
                );
              }) : <tr><td colSpan={5} className="py-8 text-center text-slate-500"><ClipboardList className="mx-auto mb-2 h-7 w-7 text-slate-300" />Không có công việc phù hợp bộ lọc.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-slate-500">
            Hiển thị{" "}
            <b>
              {filteredTasks.length ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, filteredTasks.length)}
            </b>{" "}
            trong <b>{filteredTasks.length}</b> kết quả.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-slate-600">
              <span>Số bản ghi mỗi trang</span>
              <select
                aria-label="Số bản ghi mỗi trang"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40"
                disabled={currentPage <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                Trước
              </button>
              <span aria-live="polite">
                Trang {currentPage}/{pageCount}
              </span>
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40"
                disabled={currentPage >= pageCount}
                onClick={() => setPage((value) => value + 1)}
              >
                Tiếp
              </button>
            </div>
          </div>
        </div>
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSaving) setShowCreate(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="task-create-heading" className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7">
            <header className="mb-5 flex items-start justify-between"><div><h2 id="task-create-heading" className="text-xl font-bold text-slate-900">Tạo công việc</h2></div><button type="button" aria-label="Đóng" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setShowCreate(false)}><X className="h-5 w-5" /></button></header>
            <form className="space-y-4" onSubmit={submitTask}>
              <label className="block text-sm font-semibold text-slate-700">Tiêu đề công việc *<input required className={`${inputClass} mt-1.5`} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={250} /></label>
              <label className="block text-sm font-semibold text-slate-700">Mô tả<textarea className={`${inputClass} mt-1.5 min-h-24`} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
              <fieldset className="rounded-2xl border border-slate-200 p-4">
                <legend className="px-2 text-sm font-semibold text-slate-700">Văn bản nguồn (không bắt buộc)</legend>
                <div className="flex flex-wrap gap-4 text-sm text-slate-700">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="sourceMode" checked={sourceMode === "document"} onChange={() => {
                      setSourceMode("document");
                      setSourceFile(null);
                      setSourceFileError("");
                    }} />
                    Chọn văn bản đến
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="sourceMode" checked={sourceMode === "upload"} onChange={() => {
                      setSourceMode("upload");
                      setForm((current) => ({ ...current, documentId: "" }));
                    }} />
                    Tải tệp lên
                  </label>
                </div>
                {sourceMode === "document" ? (
                  <>
                    <select
                      className={`${inputClass} mt-3`}
                      aria-label="Chọn văn bản đến"
                      value={form.documentId}
                      onChange={(event) => setForm({ ...form, documentId: event.target.value })}
                    >
                      <option value="">Không liên kết văn bản</option>
                      {documents.filter((document) => document.processingType !== "READ_ONLY").map((document) => (
                        <option key={document.id} value={document.id}>{document.name}</option>
                      ))}
                    </select>
                    {documentOptionsError && (
                      <p role="alert" className="mt-2 text-sm text-rose-700">
                        Không thể tải văn bản đến: {documentOptionsError}{" "}
                        <button type="button" className="font-semibold underline" disabled={isLoadingOptions} onClick={() => void loadOptions()}>Thử lại</button>
                      </p>
                    )}
                  </>
                ) : (
                  <div className="mt-3">
                    <div className="flex items-center gap-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-700">
                        <Upload className="h-4 w-4 shrink-0 text-blue-700" />
                        <span className="min-w-0 flex-1 truncate">{sourceFile?.name ?? "Chọn tệp văn bản nguồn"}</span>
                        <input type="file" className="sr-only" accept={TASK_FILE_ACCEPT} aria-label="Tệp văn bản nguồn" onChange={(event) => {
                          selectSourceFile(event.target.files?.[0] ?? null);
                          event.currentTarget.value = "";
                        }} />
                      </label>
                      {(sourceFile || sourceFileError) && <button type="button" className="shrink-0 whitespace-nowrap text-xs font-semibold text-rose-700 hover:underline" onClick={() => selectSourceFile(null)}>Bỏ chọn tệp</button>}
                    </div>
                    {sourceFileError && <p role="alert" className="mt-2 text-sm text-rose-700">{sourceFileError}</p>}
                    <p className="mt-2 text-xs text-slate-500">PDF, PNG, JPG, DOC, DOCX, XLS hoặc XLSX; tối đa 25 MB. Tệp được lưu riêng cho công việc.</p>
                  </div>
                )}
              </fieldset>
              {(canChooseAnyDepartment || hasPermission("TASK_ASSIGN")) && (
                <fieldset className="rounded-2xl border border-slate-200 p-4">
                  <legend className="px-2 text-sm font-semibold text-slate-700">Hình thức giao việc</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {canChooseAnyDepartment && <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${form.assignmentMode === "department" ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
                      <input type="radio" name="assignmentMode" value="department" checked={form.assignmentMode === "department"} onChange={() => setForm({ ...form, assignmentMode: "department", assigneeId: "" })} />
                      <span><span className="block text-sm font-semibold">Giao 1 phòng phụ trách</span><span className="mt-1 block text-xs text-slate-500">Lãnh đạo phòng tiếp nhận và phân công chuyên viên.</span></span>
                    </label>}
                    {(canChooseAnyDepartment || isDepartmentLeader) && <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${(form.assignmentMode === "direct" || (isDepartmentLeader && form.assignmentMode !== "multiple")) ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
                      <input type="radio" name="assignmentMode" value="direct" checked={form.assignmentMode === "direct" || (isDepartmentLeader && form.assignmentMode !== "multiple")} onChange={() => setForm({ ...form, assignmentMode: "direct" })} />
                      <span><span className="block text-sm font-semibold">Giao trực tiếp cho chuyên viên / cán bộ</span><span className="mt-1 block text-xs text-slate-500">Chọn phòng ban và chọn chuyên viên thực hiện.</span></span>
                    </label>}
                    {hasPermission("TASK_ASSIGN") && <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${form.assignmentMode === "multiple" ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
                      <input type="radio" name="assignmentMode" value="multiple" checked={form.assignmentMode === "multiple"} onChange={() => setForm({ ...form, assignmentMode: "multiple", assigneeId: "" })} />
                      <span><span className="block text-sm font-semibold">Giao nhiều phòng</span><span className="mt-1 block text-xs text-slate-500">Công việc giao cho nhiều phòng ban, tiếp nhận và xử lý độc lập;</span></span>
                    </label>}
                  </div>
                </fieldset>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-700">Cơ quan<input readOnly className={`${inputClass} mt-1.5 bg-slate-50`} value={currentOrganizationName || "Không xác định được cơ quan"} /></label>
                {canChooseAnyDepartment && form.assignmentMode !== "multiple" && (
                  <label className="text-sm font-semibold text-slate-700">Phòng ban *<select required className={`${inputClass} mt-1.5`} value={form.departmentId} onChange={(event) => setForm({ ...form, departmentId: event.target.value, assigneeId: "" })}><option value="">Chọn phòng ban</option>{currentOrganizationDepartments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                )}
                {form.assignmentMode === "multiple" && (
                  <fieldset className="sm:col-span-2 rounded-xl border border-slate-200 p-3">
                    <legend className="px-1 text-sm font-semibold text-slate-700">Phòng ban nhận việc *</legend>
                    <div className="max-h-48 space-y-2 overflow-y-auto">
                      {currentOrganizationDepartments.map((department) => (
                        <label key={department.id} className="flex items-center gap-2 text-sm text-slate-700">
                          <input type="checkbox" checked={form.departmentIds.includes(department.id)} onChange={(event) => {
                            const checked = event.target.checked;
                            setForm((current) => ({
                              ...current,
                              departmentIds: checked ? [...current.departmentIds, department.id] : current.departmentIds.filter((id) => id !== department.id),
                              mainDepartmentId: !checked && current.mainDepartmentId === department.id ? "" : current.mainDepartmentId,
                            }));
                          }} />
                          {department.name}
                        </label>
                      ))}
                      {!currentOrganizationDepartments.length && <p className="text-sm text-slate-500">Không có phòng ban đang hoạt động trong cơ quan.</p>}
                    </div>
                    <label className="mt-4 block text-sm font-semibold text-slate-700">
                      Phòng phụ trách chính *
                      <select required disabled={!form.departmentIds.length} className={`${inputClass} mt-1.5 disabled:bg-slate-50`} value={form.mainDepartmentId} onChange={(event) => setForm({ ...form, mainDepartmentId: event.target.value })}>
                        <option value="">Chọn phòng phụ trách chính</option>
                        {currentOrganizationDepartments.filter((department) => form.departmentIds.includes(department.id)).map((department) => (
                          <option key={department.id} value={department.id}>{department.name}</option>
                        ))}
                      </select>
                      <span className="mt-1 block text-xs font-normal text-slate-500">Các phòng còn lại phối hợp xử lý.</span>
                    </label>
                  </fieldset>
                )}
                {((isDepartmentLeader && form.assignmentMode !== "multiple") ||
                  (canChooseAnyDepartment && form.assignmentMode === "direct")) && (
                  <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                    Chuyên viên nhận việc *
                    <select required className={`${inputClass} mt-1.5`} value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })} disabled={!targetDepartmentId || isLoadingOptions}>
                      <option value="">Chọn chuyên viên</option>
                      {departmentUsers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                )}
                <label className="text-sm font-semibold text-slate-700">Ngày bắt đầu<input type="date" className={`${inputClass} mt-1.5`} value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label>
                <label className="text-sm font-semibold text-slate-700">Hạn xử lý *<input required type="date" min={form.startDate || undefined} className={`${inputClass} mt-1.5`} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
                <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Mức ưu tiên<select className={`${inputClass} mt-1.5`} value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              </div>
              <div className="flex flex-wrap gap-5 text-sm text-slate-700"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.isImportant} onChange={(event) => setForm({ ...form, isImportant: event.target.checked })} />Công việc quan trọng</label><label className="inline-flex items-center gap-2"><input type="checkbox" checked={form.isConfidential} onChange={(event) => setForm({ ...form, isConfidential: event.target.checked })} />Công việc bảo mật</label></div>
              <footer className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700" onClick={() => setShowCreate(false)} disabled={isSaving}>Hủy</button><button type="submit" className={buttonClass} disabled={isSaving || isLoadingOptions}>{isSaving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Tạo và giao việc</button></footer>
            </form>
          </section>
        </div>
      )}
        </>
      )}

      {taskId && !detail && (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          {detailLoading || !detailError ? (
            <div className="text-sm text-slate-500">
              <LoaderCircle className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-700" />
              Đang tải chi tiết công việc...
            </div>
          ) : (
            <>
              <p role="alert" className="text-sm text-rose-700">
                {detailError}
              </p>
              <button
                type="button"
                onClick={() => router.back()}
                className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Quay lại danh sách
              </button>
            </>
          )}
        </section>
      )}

      {selectedTask && detail && (!suppressTaskDetailDialog || Boolean(taskId)) && (
        <div
          className={
            taskId
              ? "w-full"
              : "fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          }
          onMouseDown={(event) => {
            if (
              !taskId &&
              event.target === event.currentTarget &&
              !activeAction
            ) {
              setSelectedTask(null);
              setDetail(null);
            }
          }}
        >
          <section
            role={taskId ? "region" : "dialog"}
            aria-modal={taskId ? undefined : true}
            aria-labelledby="task-detail-heading"
            className={
              taskId
                ? "w-full overflow-hidden rounded-2xl bg-slate-50 shadow-sm"
                : "max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-t-3xl bg-slate-50 shadow-2xl sm:rounded-3xl"
            }
          >
            <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
              {taskId && (
                <button
                  type="button"
                  aria-label="Quay lại danh sách"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  onClick={() => {
                    setSelectedTask(null);
                    setDetail(null);
                    router.back();
                  }}
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              <div className="min-w-0 flex-1 flex">
                <h2 id="task-detail-heading" className="mt-1 text-lg font-bold text-slate-900">{detail.task.title}</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(detail.task.status)}`}>{STATUS_LABELS[detail.task.status]}</span>
                  {detail.task.isImportant && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">Quan trọng</span>}
                  {detail.task.isConfidential && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"><ShieldAlert className="h-3.5 w-3.5" />Bảo mật</span>}
                </div>
              </div>
              {!taskId && (
                <button
                  type="button"
                  aria-label="Đóng chi tiết"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  onClick={() => {
                    setSelectedTask(null);
                    setDetail(null);
                  }}
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </header>
            <div className="grid grid-cols-1 gap-5 p-4 sm:p-6">
              <main className="w-full min-w-0 space-y-4">
                {detailError && <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><AlertCircle className="h-5 w-5 shrink-0" />{detailError}</div>}
                <nav className="flex flex-wrap gap-2">{[{ value: "overview", label: "Tổng quan" }, { value: "progress", label: "Tiến độ" }, { value: "comments", label: "Trao đổi" }, { value: "history", label: "Lịch sử" }].map(({ value, label }) => <button key={value} type="button" onClick={() => setDetailTab(value as typeof detailTab)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${detailTab === value ? "bg-blue-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}>{label}</button>)}</nav>
                {detailLoading && <div className="py-5 text-center text-sm text-slate-500"><LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin" />Đang tải thông tin...</div>}
                {detail.task.isMultiDepartment && (
                  <section className={panelClass}>
                    <h3 className="text-sm font-bold text-slate-900">Các phòng ban xử lý</h3>
                    <p className="mt-1 text-sm text-slate-500">Tiến độ chung: {detail.task.progress}% (trung bình các phòng).</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      {detail.routes.map((route) => {
                        const id = text(route.id);
                        const departmentId = text(read(route, "departmentId", "department_id"));
                        const departmentName = text(route.department_name ?? route.departmentName ?? record(route.department)?.name) || departments.find((department) => department.id === departmentId)?.name || departmentId;
                        const routeStatus = text(read(route, "routeStatus", "route_status")).toUpperCase();
                        const routeWorkStatus = text(read(route, "workStatus", "work_status")).toUpperCase();
                        const routeProgress = Number(read(route, "progressPercent", "progress_percent"));
                        const routeResponsibleId = text(read(route, "responsibleUserId", "responsible_user_id"));
                        const departmentRole = read(route, "departmentRole", "department_role");
                        return (
                          <button key={id} type="button" disabled={!canChooseTaskRoute || !id || Boolean(activeAction)} aria-pressed={effectiveRouteId === id} onClick={() => {
                            setSelectedRouteId(id);
                            setProgressPercent(Number.isFinite(routeProgress) ? routeProgress : 0);
                            setDelegateUserId("");
                            setReviewFile(null);
                            setReviewResult("");
                            setReviewComment("");
                            setProgressContent("");
                            setDifficulties("");
                            setProposedSolution("");
                            setActionNote("");
                            setAcceptNote("");
                          }} className={`rounded-xl border p-3 text-left text-sm ${effectiveRouteId === id ? "border-blue-500 bg-blue-50" : "border-slate-200 bg-white"}`}>
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{departmentName || "Phòng ban không xác định"}</span>
                              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${departmentRole === "MAIN" ? "bg-amber-100 text-amber-900" : departmentRole === "COORDINATE" ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-600"}`}>
                                {departmentRoleLabel(departmentRole)}
                              </span>
                            </span>
                            <span className="mt-1 block text-slate-600">Trạng thái tiếp nhận: <span className="font-semibold text-blue-700">{routeStatus === "PENDING" ? "Chờ tiếp nhận" : routeStatus === "ACCEPTED" ? "Đã tiếp nhận" : routeStatus || "—"}</span></span>
                            <span className="block text-slate-600">Trạng thái xử lý: <span className="font-semibold text-blue-700">{STATUS_LABELS[routeWorkStatus as TaskStatus] ?? (routeWorkStatus || "—")} · {Number.isFinite(routeProgress) ? routeProgress : 0}%</span></span>
                            <span className="block text-slate-600">Phụ trách: <span className="font-semibold text-blue-700">{users.find((person) => person.id === routeResponsibleId)?.name || routeResponsibleId || "Chưa phân công"}</span></span>
                            {text(route.result) && <span className="mt-1 block whitespace-pre-wrap text-slate-600">Kết quả: <span className="font-semibold text-slate-900">{text(route.result)}</span></span>}
                          </button>
                        );
                      })}
                    </div>
                    {!effectiveRouteId && <p className="mt-3 text-sm text-amber-700">
                      {canChooseTaskRoute
                        ? "Chọn một phòng ban để thực hiện thao tác."
                        : routeSelection.matches > 1
                          ? "Có nhiều tuyến phù hợp; không thể tự xác định tuyến để thao tác."
                          : routeDepartmentLeader
                            ? "Không tìm thấy tuyến của phòng ban trực thuộc tài khoản."
                            : "Không tìm thấy tuyến được phân công cho tài khoản."}
                    </p>}
                    {isIssuer && hasPermission("TASK_UPDATE") && detail.task.status !== "COMPLETED" && (
                      <div className="group relative mt-4 w-fit">
                        <span
                          id="task-complete-tooltip"
                          role="tooltip"
                          className="invisible absolute bottom-full left-0 z-10 mb-2 w-max max-w-[min(20rem,calc(100vw-3rem))] rounded-lg bg-slate-900 px-3 py-2 text-center text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                        >
                          Lãnh đạo cơ quan bấm nút để xác nhận hoàn thành và đóng công việc
                        </span>
                        <button type="button" aria-describedby="task-complete-tooltip" className={buttonClass} disabled={Boolean(activeAction)} onClick={() => {
                          if (window.confirm("Hoàn thành công việc chung? Các phòng chưa xong vẫn tiếp tục xử lý.")) {
                            void runTaskAction("complete", `${selectedTaskPath}/complete`, {}, "Đã hoàn thành công việc chung; các phòng chưa xong vẫn tiếp tục xử lý.");
                          }
                        }}>Hoàn thành công việc chung</button>
                      </div>
                    )}
                  </section>
                )}
                {detailTab === "overview" && <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
                  <div className="min-w-0 space-y-4">
                  <article className={panelClass}>
                    <h3 className="text-sm font-bold text-slate-900">Thông tin chung</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                      {detail.task.description || "Chưa có mô tả."}
                    </p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {[
                        ["Bắt đầu: ", displayDate(detail.task.startDate)],
                        ["Hạn xử lý: ", displayDate(detail.task.dueDate)],
                        ["Phòng ban: ", detail.task.isMultiDepartment ? "Nhiều phòng ban" : detail.task.departmentName || "—"],
                        [
                          "Văn bản nguồn: ", "",
                        ],
                        ["Người giao: ", detail.task.assignedByName || "—"],
                        [
                          "Người phụ trách: ",
                          detail.task.isMultiDepartment ? "Theo từng phòng" : detail.task.responsibleUserName || "Chưa phân công",
                        ],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-xl bg-slate-50 p-3">
                          <span className="text-xs text-slate-500">{label}</span>
                          <span className="mt-1 ml-1 text-sm font-semibold text-slate-800">
                            {value}
                          </span>
                          {label === "Hạn xử lý: " && detailDeadlineReminder && (
                            <span
                              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${detailDeadlineReminder.tone}`}
                            >
                              {detailDeadlineReminder.label}
                            </span>
                          )}
                          {label === "Văn bản nguồn: " && detail.task.documentId && (
                            <button
                              type="button"
                              onClick={() => {
                                const document = documents.find((item) => item.id === detail.task.documentId);
                                setPreviewFile({
                                  path: `/api/documents/${encodeURIComponent(detail.task.documentId)}/file`,
                                  name: document?.previewName || "Văn bản nguồn",
                                  filename: document?.filename,
                                });
                              }}
                              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Xem file
                            </button>
                          )}
                          {label === "Văn bản nguồn: " && detail.task.sourceFile && (
                            <div className="mt-2 flex flex-wrap gap-3">
                              <button type="button" onClick={() => setPreviewFile({
                                path: `/api/tasks/${encodeURIComponent(detail.task.id)}/source-file`,
                                name: detail.task.sourceFile?.name,
                              })} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                                <FileText className="h-3.5 w-3.5" /> Xem file
                              </button>
                              <a href={`/api/tasks/${encodeURIComponent(detail.task.id)}/source-file`} download className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                                <Download className="h-3.5 w-3.5" /> Tải xuống
                              </a>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    {!isAssigningUser && taskRouteStatus === "PENDING" &&
                      (detail.task.isMultiDepartment || ["NEW", "ASSIGNED"].includes(detail.task.status)) && (
                        <div className="mt-5 border-t border-slate-200 pt-4">
                          <h4 className="text-sm font-bold text-slate-900">
                            Tiếp nhận công việc
                          </h4>
                          <textarea
                            className={`${inputClass} mt-3 min-h-16`}
                            placeholder="Ghi chú tiếp nhận (không bắt buộc)"
                            value={acceptNote}
                            onChange={(event) =>
                              setAcceptNote(event.target.value)
                            }
                          />
                          <button
                            type="button"
                            className={`${buttonClass} mt-3`}
                            disabled={Boolean(activeAction)}
                            onClick={() =>
                              void runTaskAction(
                                "accept",
                                `${selectedTaskPath}/accept`,
                                { note: acceptNote.trim() || null },
                                "Đã tiếp nhận công việc.",
                              )
                            }
                          >
                            {activeAction === "accept" ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            Tiếp nhận
                          </button>
                        </div>
                      )}
                  </article>
                  </div>
                  <div className="min-w-0 space-y-4">
                  <article className={panelClass}>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <UsersRound className="h-4 w-4 text-blue-600" />
                      Người phụ trách &amp; phân công
                    </h3>
                    <div className="mt-3 space-y-2">
                      <div className="rounded-xl bg-blue-50 p-3">
                        <p className="text-xs font-medium text-blue-700">
                          Người phụ trách hiện tại: <b>{responsibleUserName || "Chưa phân công"}</b>
                        </p>
                      </div>
                      {!detail.task.isMultiDepartment && detail.assignments
                        .filter(
                          (item) =>
                            item.isActive !== false &&
                            item.is_active !== false &&
                            assignmentUserId(item) !== responsibleUserId,
                        )
                        .map((item, index) => {
                          const userId = assignmentUserId(item);
                          const name = assignmentUserName(item, users);
                          return (
                            <div
                              key={text(item.id) || userId || index}
                              className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"
                            >
                              <div>
                                <p className="text-sm font-semibold text-slate-800">
                                  {name || "Không xác định người được phân công"}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {text(
                                    item.assignmentType ??
                                      item.assignment_type ??
                                      item.role,
                                  ) || "Chuyên viên được phân công"}
                                  {itemDate(item)
                                    ? ` · ${displayDate(itemDate(item))}`
                                    : ""}
                                </p>
                              </div>
                              <span className="text-xs text-emerald-700">
                                Đang tham gia
                              </span>
                            </div>
                          );
                        })}
                      {!responsibleUserId && (detail.task.isMultiDepartment || !activeTaskAssignments.length) && (
                          <p className="text-sm text-slate-500">
                            Chưa có chuyên viên được phân công.
                          </p>
                        )}
                    </div>
                    {canDelegateTask({
                      hasPermission: hasPermission("TASK_ASSIGN"),
                      isDepartmentLeader: routeDepartmentLeader,
                      isOrganizationLeader: canChooseTaskRoute,
                      isMultiDepartment: detail.task.isMultiDepartment,
                      hasRoute: Boolean(taskRoute),
                      routeType: taskRouteType,
                      routeStatus: taskRouteStatus,
                      workStatus,
                      responsibleUserId,
                    }) && (
                      <div className="mt-5 border-t border-slate-200 pt-4">
                        <h4 className="text-sm font-bold text-slate-900">
                          Phân công chuyên viên
                        </h4>
                        <select
                          className={`${inputClass} mt-3`}
                          aria-label="Chọn chuyên viên"
                          value={delegateUserId}
                          onChange={(event) =>
                            setDelegateUserId(event.target.value)
                          }
                        >
                          <option value="">Chọn chuyên viên</option>
                          {filteredSpecialists.map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name}
                            </option>
                          ))}
                        </select>
                        <textarea
                          className={`${inputClass} mt-3 min-h-16`}
                          placeholder="Ghi chú giao việc"
                          value={actionNote}
                          onChange={(event) => setActionNote(event.target.value)}
                        />
                        <button
                          type="button"
                          className={`${buttonClass} mt-3 w-full`}
                          disabled={!filteredSpecialists.some((person) => person.id === delegateUserId) || Boolean(activeAction)}
                          onClick={() =>
                            void runTaskAction(
                              "delegate",
                              `${selectedTaskPath}/delegate`,
                              {
                                assigneeId: delegateUserId,
                                note: actionNote.trim() || null,
                              },
                              "Đã phân công cho chuyên viên.",
                            )
                          }
                        >
                          {activeAction === "delegate" && (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          )}
                          Giao cho chuyên viên
                        </button>
                      </div>
                    )}
                    {detail.subtasks.length > 0 && (
                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <h4 className="text-sm font-semibold text-slate-800">
                          Nhiệm vụ con
                        </h4>
                        <ul className="mt-2 space-y-2">
                          {detail.subtasks.map((item, index) => (
                            <li
                              key={text(item.id) || index}
                              className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"
                            >
                              {itemTitle(item)}
                              {item.status ? ` · ${text(item.status)}` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {canSendAlerts && (
                      <button
                        type="button"
                        className={`${buttonClass} mt-4 w-full`}
                        disabled={Boolean(activeAction) || alertSubmitting}
                        onClick={openTaskAlerts}
                      >
                        <ShieldAlert className="h-4 w-4" />
                        GỬI CẢNH BÁO
                      </button>
                    )}
                    {canRemind && (
                      <div className="group relative mt-4 w-full">
                        <span
                          id="task-reminder-tooltip"
                          role="tooltip"
                          className="invisible absolute bottom-full left-1/2 z-10 mb-2 w-max max-w-[min(20rem,calc(100vw-3rem))] -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-center text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                        >
                          Gửi email nhắc việc nhanh đến cán bộ phụ trách
                        </span>
                        <button
                          type="button"
                          aria-describedby="task-reminder-tooltip"
                          className={`${buttonClass} w-full`}
                          disabled={Boolean(activeAction) || reminderTargetMissing}
                          onClick={() => void sendReminder()}
                        >
                          {activeAction === "remind" ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <MailWarning className="h-4 w-4" />
                          )}
                          {activeAction === "remind" ? "ĐANG GỬI..." : "NHẮC VIỆC QUA EMAIL"}
                        </button>
                        {reminderTargetMissing && (
                          <p className="mt-2 text-xs text-slate-500">Chưa xác định được phòng ban hoặc người phụ trách để gửi cảnh báo.</p>
                        )}
                      </div>
                    )}
                  </article>
                  <div className="grid gap-4">
                    {workStatus === "PENDING_REVIEW" && <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm leading-5 text-violet-800">Công việc đang chờ lãnh đạo xem xét.</div>}
                  </div>
                  </div>
                </div>}
                {detailTab === "progress" && <div className="space-y-4">
                  <div className="grid items-start gap-4 lg:grid-cols-[7fr_3fr]">
                    {hasPermission("TASK_UPDATE_PROGRESS") && ["ASSIGNED", "IN_PROGRESS"].includes(workStatus) && (!detail.task.isMultiDepartment || isResponsible || isIssuer) && <form onSubmit={submitProgress} className={`${panelClass} space-y-3`}><h3 className="text-sm font-bold text-slate-900">Cập nhật tiến độ</h3><label className="block text-sm font-medium text-slate-700">Tỉ lệ hoàn thành: {progressPercent}%<input className="mt-2 w-full accent-blue-700" type="range" min="0" step={detail.task.isMultiDepartment ? 1 : 10} max="100" value={progressPercent} onChange={(event) => setProgressPercent(Number(event.target.value))} /></label><label className="block text-sm font-medium text-slate-700">Nội dung thực hiện *<textarea required className={`${inputClass} mt-1.5 min-h-20`} value={progressContent} onChange={(event) => setProgressContent(event.target.value)} /></label><label className="block text-sm font-medium text-slate-700">Khó khăn<textarea className={`${inputClass} mt-1.5 min-h-16`} value={difficulties} onChange={(event) => setDifficulties(event.target.value)} /></label><label className="block text-sm font-medium text-slate-700">Giải pháp đề xuất<textarea className={`${inputClass} mt-1.5 min-h-16`} value={proposedSolution} onChange={(event) => setProposedSolution(event.target.value)} /></label><button className={buttonClass} disabled={Boolean(activeAction)}>{activeAction === "progress" && <LoaderCircle className="h-4 w-4 animate-spin" />}Lưu cập nhật</button></form>}
                    <TimelineList
                      items={sortTimelineItems([
                        ...detail.progress,
                        ...detail.history.filter(isReviewHistoryItem),
                      ])}
                      empty="Chưa có cập nhật tiến độ."
                      users={users}
                      translateActions
                    >
                      {detail.task.resultFiles.length > 0 && (
                        <section className="mt-4 border-t border-slate-100 pt-4">
                          <h3 className="text-sm font-bold text-slate-900">
                            Tệp kết quả đã trình
                          </h3>
                          <ul className="mt-3 space-y-2">
                            {detail.task.resultFiles.map((file) => (
                              <li
                                key={file.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"
                              >
                                <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
                                  <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                                  <span className="truncate">{file.name}</span>
                                  {detail.task.isMultiDepartment && <span className="text-xs text-slate-500">{(() => {
                                    const route = detail.routes.find((item) => text(item.id) === file.routeId);
                                    const departmentId = text(route && read(route, "departmentId", "department_id"));
                                    return departments.find((department) => department.id === departmentId)?.name || departmentId || "Không xác định phòng";
                                  })()}</span>}
                                  {file.size !== null && (
                                    <span className="shrink-0 text-xs text-slate-500">
                                      {(file.size / 1024 / 1024).toFixed(2)} MB
                                    </span>
                                  )}
                                </span>
                                {file.downloadUrl && resultFileHref(file.downloadUrl) && (
                                  <span className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setPreviewFile({
                                          path: resultFileHref(file.downloadUrl),
                                          name: file.name,
                                        })}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                                      >
                                        Xem file <FileText className="h-3.5 w-3.5" />
                                    </button>
                                    <a
                                      href={resultFileHref(file.downloadUrl)}
                                      download
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                                    >
                                      Tải xuống
                                    </a>
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </TimelineList>
                  </div>
                  {(detail.task.isMultiDepartment || hasPermission("TASK_APPROVE")) && workStatus === "PENDING_REVIEW" && (
                    <article className={`${panelClass} space-y-3`}>
                      <h3 className="text-sm font-bold text-slate-900">Phê duyệt kết quả</h3>
                      <textarea
                        className={`${inputClass} min-h-20`}
                        placeholder="Nhận xét bắt buộc"
                        value={reviewComment}
                        onChange={(event) => setReviewComment(event.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          disabled={Boolean(activeAction)}
                          onClick={() => submitReview("APPROVE")}
                        >
                          <Check className="h-4 w-4" />
                          Phê duyệt
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          disabled={Boolean(activeAction)}
                          onClick={() => submitReview("REJECT")}
                        >
                          <X className="h-4 w-4" />
                          Trả lại
                        </button>
                      </div>
                    </article>
                  )}
                  {hasPermission("TASK_SUBMIT") && ["IN_PROGRESS", "ASSIGNED"].includes(workStatus) && (!detail.task.isMultiDepartment || isResponsible) && (
                    <form onSubmit={submitReviewResult} className={`${panelClass} space-y-3`}>
                      <h3 className="text-sm font-bold text-slate-900">Trình kết quả</h3>
                      <textarea
                        required
                        className={`${inputClass} min-h-24`}
                        placeholder="Mô tả kết quả đã thực hiện..."
                        value={reviewResult}
                        onChange={(event) => setReviewResult(event.target.value)}
                      />
                      <div className="flex items-center gap-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-700 hover:border-blue-400 hover:bg-blue-50/40">
                          <Upload className="h-4 w-4 shrink-0 text-blue-700" />
                          <span className="min-w-0 flex-1 truncate">
                            {reviewFile?.name ?? "Đính kèm tệp"}
                          </span>
                          <input
                            type="file"
                            className="sr-only"
                            accept={TASK_FILE_ACCEPT}
                            aria-label="Tệp kết quả PDF, ảnh, Word hoặc Excel"
                            onChange={(event) => {
                              selectReviewFile(event.target.files?.[0] ?? null)
                              event.currentTarget.value = "";
                            }}
                          />
                        </label>
                        {reviewFile && (
                          <button
                            type="button"
                            className="shrink-0 text-xs font-semibold text-rose-700 hover:underline"
                            onClick={() => setReviewFile(null)}
                          >
                            Bỏ chọn tệp
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Chấp nhận PDF, PNG, JPG, DOC, DOCX, XLS hoặc XLSX, tối đa 25 MB. Tệp DOC và XLS cần tải xuống để xem.
                      </p>
                      <button className={buttonClass} disabled={Boolean(activeAction)}>
                        {activeAction === "submit-review" ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowRight className="h-4 w-4" />
                        )}
                        Trình lãnh đạo phê duyệt
                      </button>
                    </form>
                  )}
                </div>}
                {detailTab === "comments" && (
                  <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
                    <form onSubmit={submitComment} className={`${panelClass} min-w-0 space-y-3`}>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <MessageSquare className="h-4 w-4 text-blue-600" />Trao đổi công việc
                      </h3>
                      <textarea required className={`${inputClass} min-h-20`} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Nhập nội dung trao đổi..." />
                      <button className={buttonClass} disabled={Boolean(activeAction)}>Gửi trao đổi</button>
                    </form>
                    <TimelineList items={detail.comments} empty="Chưa có trao đổi nào." users={users} />
                  </div>
                )}
                {detailTab === "history" && <div className="space-y-4"><TimelineList items={detail.history} empty="Chưa có lịch sử thao tác." heading="Lịch sử hoạt động" translateActions users={users} /></div>}
              </main>
            </div>
          </section>
        </div>
      )}

      {showTaskAlerts && selectedTask && detail && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !alertSubmitting) {
              closeTaskAlerts();
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-alert-heading"
            className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-t-3xl bg-slate-50 shadow-2xl sm:rounded-3xl"
          >
            <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
              <div className="min-w-0 flex-1">
                <h2 id="task-alert-heading" className="text-lg font-bold text-slate-900">
                  Gửi cảnh báo - {detail.task.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng gửi cảnh báo"
                disabled={alertSubmitting}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                onClick={closeTaskAlerts}
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <form onSubmit={submitTaskAlert} className={`${panelClass} space-y-4`}>
                {detail.task.isMultiDepartment && (
                  <label className="block text-sm font-semibold text-slate-700">
                    Tuyến xử lý *
                    <select
                      required
                      className={`${inputClass} mt-1.5`}
                      value={alertRouteId}
                      disabled={!eligibleAlertRoutes.length || alertSubmitting}
                      onChange={(event) => {
                        setAlertRouteId(event.target.value);
                        setAlertRecipientId("");
                      }}
                    >
                      <option value="">Chọn tuyến đang chờ hoặc đã tiếp nhận</option>
                      {eligibleAlertRoutes.map((route) => {
                        const departmentId = text(read(route, "departmentId", "department_id"));
                        const departmentName = text(
                          route.departmentName ??
                            route.department_name ??
                            record(route.department)?.name,
                        ) || departments.find((item) => item.id === departmentId)?.name || departmentId;
                        const routeStatus = text(
                          read(route, "routeStatus", "route_status"),
                        ).toUpperCase();
                        return (
                          <option key={text(route.id)} value={text(route.id)}>
                            {departmentName} · {routeStatus === "PENDING" ? "Chờ tiếp nhận" : "Đã tiếp nhận"}
                          </option>
                        );
                      })}
                    </select>
                    {!eligibleAlertRoutes.length && (
                      <span className="mt-1 block text-xs font-normal text-amber-700">
                        Nhiệm vụ chưa có tuyến đang chờ hoặc đã tiếp nhận để gửi cảnh báo.
                      </span>
                    )}
                  </label>
                )}

                <label className="block text-sm font-semibold text-slate-700">
                  Loại người nhận *
                  <select
                    className={`${inputClass} mt-1.5`}
                    value={alertRecipientType}
                    disabled={alertSubmitting}
                    onChange={(event) => {
                      setAlertRecipientType(event.target.value as TaskAlertRecipientType);
                      setAlertRecipientId("");
                    }}
                  >
                    <option value="RESPONSIBLE">Cán bộ phụ trách hiện tại</option>
                    {hasTaskAlertRole(userRoles, "LANH_DAO_CO_QUAN") && (
                      <option value="DEPARTMENT_LEADER">Lãnh đạo phòng ban</option>
                    )}
                  </select>
                </label>

                <label className="block text-sm font-semibold text-slate-700">
                  Tài khoản nhận *
                  <select
                    required
                    className={`${inputClass} mt-1.5`}
                    value={alertRecipientId}
                    disabled={!alertRecipients.length || alertSubmitting}
                    onChange={(event) => setAlertRecipientId(event.target.value)}
                  >
                    <option value="">Chọn tài khoản</option>
                    {alertRecipients.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}{person.email ? ` · ${person.email}` : ""}
                      </option>
                    ))}
                  </select>
                  {!alertRecipients.length && (
                    <span className="mt-1 block text-xs font-normal text-amber-700">
                      {alertRecipientType === "RESPONSIBLE"
                        ? "Không tìm thấy cán bộ phụ trách hiện tại đang hoạt động và chưa khóa."
                        : "Không tìm thấy lãnh đạo phòng đang hoạt động và chưa khóa trong phòng ban này."}
                    </span>
                  )}
                  {alertMethod === "EMAIL" && selectedAlertRecipient && !selectedAlertRecipient.email?.trim() && (
                    <span className="mt-1 block text-xs font-normal text-rose-700">
                      Tài khoản này chưa có email nên không thể chọn phương thức gửi email.
                    </span>
                  )}
                </label>

                <fieldset>
                  <legend className="text-sm font-semibold text-slate-700">
                    Phương thức gửi *
                  </legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {([
                      {
                        value: "IN_APP",
                        title: "Thông báo nội bộ",
                        description: "Gửi qua hệ thống.",
                      },
                      {
                        value: "EMAIL",
                        title: "Email",
                        description: "Gửi đến địa chỉ email.",
                      },
                    ] as const).map((method) => (
                      <label
                        key={method.value}
                        className={`cursor-pointer rounded-xl border p-3 transition ${
                          alertMethod === method.value
                            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <span className="flex items-start gap-2">
                          <input
                            type="radio"
                            name="task-alert-method"
                            value={method.value}
                            checked={alertMethod === method.value}
                            disabled={alertSubmitting}
                            onChange={() => setAlertMethod(method.value)}
                            className="mt-1 accent-blue-700"
                          />
                          <span>
                            <span className="block text-sm font-semibold text-slate-800">
                              {method.title}
                            </span>
                            <span className="mt-1 block text-xs leading-5 text-slate-500">
                              {method.description}
                            </span>
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <label className="block text-sm font-semibold text-slate-700">
                  Nội dung cảnh báo *
                  <textarea
                    required
                    className={`${inputClass} mt-1.5 min-h-28`}
                    value={alertMessage}
                    disabled={alertSubmitting}
                    onChange={(event) => setAlertMessage(event.target.value)}
                    placeholder="Nhập nội dung cần gửi..."
                  />
                </label>

                <button
                  type="submit"
                  className={`${buttonClass} w-full`}
                  disabled={
                    alertSubmitting ||
                    !selectedAlertRecipient ||
                    !alertMessage.trim() ||
                    (alertMethod === "EMAIL" && !selectedAlertRecipient.email?.trim()) ||
                    (detail.task.isMultiDepartment && !alertRoute)
                  }
                >
                  {alertSubmitting ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  {alertSubmitting ? "ĐANG GỬI..." : "GỬI CẢNH BÁO"}
                </button>
              </form>

              <section className={`${panelClass} min-w-0`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Lịch sử cảnh báo
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span role="img" aria-label={`${alertHistory.total} lần gửi`} title={`${alertHistory.total} lần gửi`} className="inline-flex items-center gap-1">
                        <Send aria-hidden="true" className="h-3.5 w-3.5" />
                        {alertHistory.total}
                      </span>
                      <span role="img" aria-label={`${alertHistory.sent} thành công`} title={`${alertHistory.sent} thành công`} className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                        {alertHistory.sent}
                      </span>
                      <span role="img" aria-label={`${alertHistory.failed} thất bại`} title={`${alertHistory.failed} thất bại`} className="inline-flex items-center gap-1 text-rose-700">
                        <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                        {alertHistory.failed}
                      </span>
                      <span role="img" aria-label={`${alertHistory.pending} chờ xác nhận`} title={`${alertHistory.pending} chờ xác nhận`} className="inline-flex items-center gap-1 text-amber-700">
                        <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                        {alertHistory.pending}
                      </span>
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                    Trang {alertHistoryPage} / {alertHistoryPageCount}
                  </span>
                </div>

                {alertHistoryError && (
                  <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                    {alertHistoryError}
                  </p>
                )}
                {alertHistoryLoading ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    <LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-700" />
                    Đang tải lịch sử...
                  </div>
                ) : alertHistory.items.length ? (
                  <div className="mt-3 space-y-2">
                    {alertHistory.items.map((item, index) => {
                      const sender = record(item.sender ?? item.senderUser ?? item.sender_user);
                      const recipient = record(item.recipient ?? item.recipientUser ?? item.recipient_user);
                      const senderName = text(
                        item.senderName ?? item.sender_name ??
                          sender?.fullName ?? sender?.full_name ?? sender?.name ?? item.sender,
                      ) || "Không xác định";
                      const recipientName = text(
                        item.recipientName ?? item.recipient_name ??
                          recipient?.fullName ?? recipient?.full_name ?? recipient?.name ?? item.recipient,
                      ) || "Không xác định";
                      const status = text(item.status).toUpperCase();
                      const method = text(item.method).toUpperCase();
                      const statusStyleName = status === "FAILED"
                        ? "bg-rose-50 text-rose-700"
                        : status === "PENDING"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-700";
                      const statusLabel = status === "FAILED"
                        ? "Thất bại"
                        : status === "PENDING"
                          ? "Chờ xác nhận"
                          : status === "SENT" || status === "SUCCESS"
                            ? "Đã gửi"
                            : status || "Không rõ";
                      const timestamp = text(
                        item.sentAt ?? item.sent_at ?? item.createdAt ?? item.created_at,
                      );
                      return (
                        <article
                          key={text(item.id) || `${alertHistoryPage}-${index}`}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 text-sm font-semibold text-slate-800">
                              {recipientName}
                            </p>
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusStyleName}`}>
                                {statusLabel}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                method === "EMAIL"
                                  ? "border-violet-200 bg-violet-50 text-violet-700"
                                  : "border-blue-200 bg-blue-50 text-blue-700"
                              }`}
                            >
                              {method === "EMAIL" ? "Email" : "Thông báo nội bộ"}
                            </span>
                            <span>Người gửi: {senderName}</span>
                            {timestamp && <span>· {displayDateTime(timestamp)}</span>}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-5 text-slate-600">
                            {text(item.message ?? item.content) || "Không có nội dung"}
                          </p>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-slate-500">
                    {alertHistoryError ? "Chưa thể tải lịch sử cảnh báo." : "Chưa có cảnh báo nào cho công việc này."}
                  </p>
                )}

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={alertHistoryPage <= 1 || alertHistoryLoading}
                    onClick={() => {
                      setAlertHistoryLoading(true);
                      setAlertHistoryError(null);
                      setAlertHistoryPage((current) => Math.max(1, current - 1));
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Trước
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={alertHistoryPage >= alertHistoryPageCount || alertHistoryLoading}
                    onClick={() => {
                      setAlertHistoryLoading(true);
                      setAlertHistoryError(null);
                      setAlertHistoryPage((current) => Math.min(alertHistoryPageCount, current + 1));
                    }}
                  >
                    Sau
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            </div>
          </section>
        </div>
      )}

      {!taskId && selectedTask && !detail && detailLoading && <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/50"><div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-600"><LoaderCircle className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-700" />Đang tải chi tiết công việc...</div></div>}
      {previewFile && <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
    </div>
  );
}

function TimelineList({
  items,
  empty,
  heading,
  translateActions = false,
  users = [],
  children,
}: {
  items: Record<string, unknown>[];
  empty: string;
  heading?: string;
  translateActions?: boolean;
  users?: Option[];
  children?: ReactNode;
}) {
  return (
    <section className={panelClass}>
      <h3 className="text-sm font-bold text-slate-900">{heading ?? "Lịch sử cập nhật"}</h3>
      {items.length ? (
        <div className="mt-3 space-y-3">
          {items.map((item, index) => {
            const difficulty = text(item.difficulties ?? item.challenges);
            const solution = text(item.proposedSolution ?? item.proposed_solution);
            const reviewNote = isReviewHistoryItem(item)
              ? text(
                  item.comment ??
                    item.reviewComment ??
                    item.review_comment ??
                    item.note ??
                    item.reviewNote ??
                    item.review_note ??
                    item.reason,
                )
              : "";
            const actor = itemActor(item, users);
            return (
              <article key={text(item.id) || index} className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-5 text-slate-700">
                    <span className="font-bold text-slate-500">
                      {actor || "Không xác định"}
                    </span>
                    {" - "}
                    {translateActions ? historyItemTitle(item) : itemTitle(item)}
                  </p>
                  {itemDate(item) && <time className="shrink-0 text-[11px] text-slate-500">{displayDateTime(itemDate(item))}</time>}
                </div>
                {reviewNote && <p className="mt-2 text-xs text-slate-600">Nhận xét: {reviewNote}</p>}
                {difficulty && <p className="mt-2 text-xs text-amber-800">Khó khăn: {difficulty}</p>}
                {solution && <p className="mt-1 text-xs text-blue-800">Giải pháp đề xuất: {solution}</p>}
                {item.progressPercent !== undefined && <p className="mt-2 text-xs font-semibold text-blue-700">Tiến độ {text(item.progressPercent)}%</p>}
              </article>
            );
          })}
        </div>
      ) : <p className="mt-3 text-sm text-slate-500">{empty}</p>}
      {children}
    </section>
  );
}
