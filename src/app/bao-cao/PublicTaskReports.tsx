"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Shield,
  CheckCircle2,
  ClipboardList,
  Clock3,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/auth/api";
import {
  buildReportTaskHref,
  mergeDepartmentReportRows,
  type DepartmentReportRow,
  type ReportTaskLinkFilters,
} from "@/lib/public-task-report";

type ReportRow = DepartmentReportRow;

type ReportTotals = Pick<
  ReportRow,
  | "total"
  | "new"
  | "assigned"
  | "inProgress"
  | "pendingReview"
  | "completed"
  | "cancelled"
  | "overdue"
>;

type DueDateRange = {
  from: string;
  to: string;
};

type DateFilterPreset = "all" | "week" | "month" | "quarter" | "custom";

type ReportStatistics = {
  total: number | null;
  overdue: number | null;
  counts: Partial<Record<keyof typeof STATUS_FIELDS, number>>;
};

const EMPTY_TOTALS: ReportTotals = {
  total: 0,
  new: 0,
  assigned: 0,
  inProgress: 0,
  pendingReview: 0,
  completed: 0,
  cancelled: 0,
  overdue: 0,
};

const EMPTY_STATISTICS: ReportStatistics = {
  total: null,
  overdue: null,
  counts: {},
};

const STATUS_FIELDS = {
  new: ["NEW", "new", "newCount", "new_count", "newTasks", "new_tasks"],
  assigned: [
    "ASSIGNED",
    "assigned",
    "assignedCount",
    "assigned_count",
    "assignedTasks",
    "assigned_tasks",
  ],
  inProgress: [
    "IN_PROGRESS",
    "inProgress",
    "in_progress",
    "inProgressCount",
    "in_progress_count",
    "inProgressTasks",
    "in_progress_tasks",
  ],
  pendingReview: [
    "PENDING_REVIEW",
    "pendingReview",
    "pending_review",
    "pendingReviewCount",
    "pending_review_count",
    "pendingReviewTasks",
    "pending_review_tasks",
  ],
  completed: [
    "COMPLETED",
    "completed",
    "completedCount",
    "completed_count",
    "completedTasks",
    "completed_tasks",
  ],
  cancelled: [
    "CANCELLED",
    "cancelled",
    "cancelledCount",
    "cancelled_count",
    "cancelledTasks",
    "cancelled_tasks",
  ],
} as const;

const STATUS_LABELS: Record<keyof typeof STATUS_FIELDS, string> = {
  new: "Mới",
  assigned: "Đã giao",
  inProgress: "Đang xử lý",
  pendingReview: "Chờ duyệt",
  completed: "Hoàn thành",
  cancelled: "Đã hủy",
};

const STATUS_CHART_COLORS: Record<keyof typeof STATUS_FIELDS, string> = {
  new: "#94a3b8",
  assigned: "#f59e0b",
  inProgress: "#2563eb",
  pendingReview: "#8b5cf6",
  completed: "#10b981",
  cancelled: "#f43f5e",
};

const SUMMARY_CARDS = [
  {
    label: "Tổng công việc",
    icon: ClipboardList,
    color: "bg-blue-50 text-blue-700",
  },
  {
    label: "Đang xử lý",
    icon: Clock3,
    color: "bg-violet-50 text-violet-700",
    href: buildReportTaskHref({ statusGroup: "active" }),
  },
  {
    label: "Quá hạn",
    icon: AlertTriangle,
    color: "bg-rose-50 text-rose-700",
    href: buildReportTaskHref({ overdue: true }),
  },
  {
    label: "Đã hoàn thành",
    icon: CheckCircle2,
    color: "bg-emerald-50 text-emerald-700",
    href: buildReportTaskHref({ status: "COMPLETED" }),
  },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function read(record: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) {
      return record[key];
    }
  }
  return undefined;
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

function numericValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function findNumber(
  record: Record<string, unknown>,
  nested: Record<string, unknown> | null,
  keys: readonly string[],
): number | null {
  for (const source of [record, nested]) {
    if (!source) continue;
    for (const key of keys) {
      const value = numericValue(source[key]);
      if (value !== null) return value;
    }
  }
  return null;
}

function flattenRows(value: unknown): Array<{
  value: unknown;
  organizationName: string;
}> {
  const root = asRecord(value);
  const payload = root && "data" in root ? root.data : value;
  const flatten = (
    entries: unknown[],
    organizationFallback = "",
  ): Array<{ value: unknown; organizationName: string }> =>
    entries.flatMap((entry) => {
      const record = asRecord(entry);
      if (!record) return [];
      const organization = asRecord(record.organization);
      const organizationName =
        text(
          read(record, "organizationName", "organization_name") ??
            (organization && read(organization, "name", "organizationName")) ??
            (typeof record.organization === "string" ? record.organization : ""),
        ) || organizationFallback;
      const departments = read(
        record,
        "departments",
        "items",
        "rows",
        "byDepartment",
        "by_department",
      );
      if (Array.isArray(departments)) {
        return flatten(departments, organizationName || "Chưa xác định cơ quan");
      }
      return [{ value: entry, organizationName }];
    });

  if (Array.isArray(payload)) return flatten(payload);
  const record = asRecord(payload);
  if (!record) throw new Error("API báo cáo không trả về dữ liệu hợp lệ.");

  const rows = read(
    record,
    "items",
    "results",
    "rows",
    "byDepartment",
    "by_department",
    "departments",
  );
  if (Array.isArray(rows)) return flatten(rows);

  const organizations = read(
    record,
    "organizations",
    "byOrganization",
    "by_organization",
  );
  if (Array.isArray(organizations)) return flatten(organizations);

  throw new Error("API báo cáo không trả về danh sách theo phòng ban hợp lệ.");
}

function normalizeReportRow(
  value: unknown,
  organizationFallback: string,
): ReportRow {
  const record = asRecord(value);
  if (!record) throw new Error("Một dòng báo cáo có định dạng không hợp lệ.");

  const department = asRecord(record.department);
  const organization = asRecord(record.organization);
  const departmentId = read(record, "departmentId", "department_id") ??
    read(record, "groupId", "group_id") ??
    department?.id;
  const statusCounts = asRecord(
    read(record, "statusCounts", "status_counts", "byStatus", "by_status", "counts"),
  );
  const statusValues = Object.fromEntries(
    Object.entries(STATUS_FIELDS).map(([field, aliases]) => [
      field,
      findNumber(record, statusCounts, aliases) ?? 0,
    ]),
  ) as Pick<
    ReportRow,
    "new" | "assigned" | "inProgress" | "pendingReview" | "completed" | "cancelled"
  >;
  const total =
    findNumber(record, null, [
      "total",
      "totalTasks",
      "total_tasks",
      "taskCount",
      "task_count",
    ]) ??
    Object.values(statusValues).reduce((sum, value) => sum + value, 0);
  const averageProgress =
    findNumber(record, null, [
      "averageProgress",
      "average_progress",
      "averageProgressPercent",
      "average_progress_percent",
      "avgProgress",
      "avg_progress",
      "avgProgressPercent",
      "avg_progress_percent",
      "progressAverage",
      "progress_average",
    ]) ?? 0;

  return {
    organizationName:
      text(
        read(record, "organizationName", "organization_name") ??
            (organization && read(organization, "name", "organizationName")) ??
            (typeof record.organization === "string" ? record.organization : ""),
      ) || organizationFallback || "Chưa xác định cơ quan",
    departmentName:
      text(
        read(record, "departmentName", "department_name", "groupName", "group_name") ??
          (department && read(department, "name", "departmentName")),
      ) ||
      text(record.name) ||
      "Chưa xác định phòng ban",
    departmentId:
      typeof departmentId === "string" || typeof departmentId === "number"
        ? String(departmentId)
        : null,
    total,
    ...statusValues,
    overdue:
      findNumber(record, null, [
        "overdue",
        "overdueCount",
        "overdue_count",
        "overdueTasks",
        "overdue_tasks",
      ]) ?? 0,
    averageProgress: Math.min(100, averageProgress),
  };
}

function normalizeReport(value: unknown): ReportRow[] {
  const rows = flattenRows(value).map(({ value: row, organizationName }) =>
    normalizeReportRow(row, organizationName),
  );
  if (!rows.length) return [];
  return rows;
}

function normalizeStatistics(value: unknown): ReportStatistics {
  const envelope = asRecord(value);
  const payload = envelope && "data" in envelope ? envelope.data : value;
  const root = asRecord(payload);
  if (!root) throw new Error("API thống kê không trả về dữ liệu hợp lệ.");
  const nested =
    asRecord(root.byStatus) ??
    asRecord(root.by_status) ??
    asRecord(root.statusCounts) ??
    asRecord(root.status_counts) ??
    asRecord(root.statistics) ??
    root;

  return {
    total: findNumber(root, null, ["total", "totalTasks", "total_tasks"]),
    overdue: findNumber(root, nested, [
      "overdue",
      "overdueCount",
      "overdue_count",
    ]),
    counts: Object.fromEntries(
      Object.entries(STATUS_FIELDS).flatMap(([status, aliases]) => {
        const value = findNumber(nested, null, aliases);
        return value === null ? [] : [[status, value]];
      }),
    ) as ReportStatistics["counts"],
  };
}

function errorMessage(value: unknown, fallback: string): string {
  if (value instanceof Error) return value.message;
  return fallback;
}

function formatNumber(value: number): string {
  return value.toLocaleString("vi-VN");
}

function DepartmentTaskLink({
  row,
  filters,
  label,
  className,
  children,
}: {
  row: ReportRow;
  filters: Omit<ReportTaskLinkFilters, "departmentId">;
  label: string;
  className: string;
  children: ReactNode;
}) {
  if (!row.departmentId) {
    return <span className={className}>{children}</span>;
  }

  return (
    <Link
      href={buildReportTaskHref({
        ...filters,
        departmentId: row.departmentId,
      })}
      aria-label={label}
      className={`${className} underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700`}
    >
      {children}
    </Link>
  );
}

function formatDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function currentWeekRange(): DueDateRange {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysFromMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysFromMonday);
  return { from: formatDateInput(start), to: formatDateInput(today) };
}

function currentMonthRange(): DueDateRange {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: formatDateInput(start), to: formatDateInput(today) };
}

function currentQuarterRange(): DueDateRange {
  const today = new Date();
  const quarterStartMonth = Math.floor(today.getMonth() / 3) * 3;
  const start = new Date(today.getFullYear(), quarterStartMonth, 1);
  const end = new Date(today.getFullYear(), quarterStartMonth + 3, 0);
  return { from: formatDateInput(start), to: formatDateInput(end) };
}

function presetButtonClass(isActive: boolean): string {
  return `rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
    isActive
      ? "border-blue-700 bg-blue-50 text-blue-800 ring-2 ring-blue-100"
      : "border-slate-200 text-slate-700 hover:bg-slate-50"
  } disabled:opacity-50`;
}

export default function PublicTaskReports() {
  const { hasRole } = useAuth();
  const canAccessReport =
    hasRole("LANH_DAO_CO_QUAN") || hasRole("ADMIN");
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [statistics, setStatistics] =
    useState<ReportStatistics>(EMPTY_STATISTICS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [dueDateFrom, setDueDateFrom] = useState("");
  const [dueDateTo, setDueDateTo] = useState("");
  const [activeDatePreset, setActiveDatePreset] =
    useState<DateFilterPreset>("all");
  const [dateFilterError, setDateFilterError] = useState<string | null>(null);

  const loadReport = useCallback(async (
    signal?: AbortSignal,
    dateRange: DueDateRange = { from: "", to: "" },
  ) => {
    if (!canAccessReport) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateRange.from) params.set("dueDateFrom", dateRange.from);
      if (dateRange.to) params.set("dueDateTo", dateRange.to);
      const reportParams = new URLSearchParams(params);
      reportParams.set("groupBy", "department");
      const query = params.size ? `?${params.toString()}` : "";
      const [reportResult, statisticsResult] = await Promise.allSettled([
        apiRequest<unknown>(
          `/tasks/statistics/report?${reportParams.toString()}`,
          { signal },
        ),
        apiRequest<unknown>(`/tasks/statistics${query}`, { signal }),
      ]);
      if (signal?.aborted) return;

      const failures: string[] = [];
      if (reportResult.status === "fulfilled") {
        try {
          setRows(
            mergeDepartmentReportRows(normalizeReport(reportResult.value)),
          );
        } catch (normalizationError) {
          setRows([]);
          failures.push(
            errorMessage(
              normalizationError,
              "Không đọc được báo cáo theo phòng ban.",
            ),
          );
        }
      } else {
        setRows([]);
        failures.push(
          errorMessage(
            reportResult.reason,
            "Không tải được báo cáo theo phòng ban.",
          ),
        );
      }

      if (statisticsResult.status === "fulfilled") {
        try {
          setStatistics(normalizeStatistics(statisticsResult.value));
        } catch (normalizationError) {
          setStatistics(EMPTY_STATISTICS);
          failures.push(
            errorMessage(
              normalizationError,
              "Không đọc được thống kê tổng quan.",
            ),
          );
        }
      } else {
        setStatistics(EMPTY_STATISTICS);
        failures.push(
          errorMessage(
            statisticsResult.reason,
            "Không tải được thống kê tổng quan.",
          ),
        );
      }

      setError(failures.length ? failures.join(" ") : null);
      if (!signal?.aborted) {
        setLastUpdated(new Date());
      }
    } catch (loadError) {
      if (signal?.aborted) return;
      setRows([]);
      setStatistics(EMPTY_STATISTICS);
      setError(
        errorMessage(loadError, "Không thể tải dữ liệu báo cáo."),
      );
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [canAccessReport]);

  useEffect(() => {
    if (!canAccessReport) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(
      () => void loadReport(controller.signal),
      0,
    );
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [canAccessReport, loadReport]);

  const rowTotals = rows.reduce<ReportTotals>(
    (result, row) => ({
      total: result.total + row.total,
      new: result.new + row.new,
      assigned: result.assigned + row.assigned,
      inProgress: result.inProgress + row.inProgress,
      pendingReview: result.pendingReview + row.pendingReview,
      completed: result.completed + row.completed,
      cancelled: result.cancelled + row.cancelled,
      overdue: result.overdue + row.overdue,
    }),
    EMPTY_TOTALS,
  );
  const totals: ReportTotals = {
    total: statistics.total ?? rowTotals.total,
    new: statistics.counts.new ?? rowTotals.new,
    assigned: statistics.counts.assigned ?? rowTotals.assigned,
    inProgress: statistics.counts.inProgress ?? rowTotals.inProgress,
    pendingReview: statistics.counts.pendingReview ?? rowTotals.pendingReview,
    completed: statistics.counts.completed ?? rowTotals.completed,
    cancelled: statistics.counts.cancelled ?? rowTotals.cancelled,
    overdue: statistics.overdue ?? rowTotals.overdue,
  };
  const active = totals.assigned + totals.inProgress + totals.pendingReview;
  const statusChartData = Object.entries(STATUS_LABELS).map(
    ([status, label]) => ({
      status: status as keyof typeof STATUS_LABELS,
      label,
      count: totals[status as keyof typeof STATUS_LABELS],
    }),
  );
  const statusChartTotal = statusChartData.reduce(
    (sum, { count }) => sum + count,
    0,
  );

  const applyDateFilter = () => {
    if (dueDateFrom && dueDateTo && dueDateFrom > dueDateTo) {
      setDateFilterError("Ngày bắt đầu không được sau ngày kết thúc.");
      return;
    }
    setDateFilterError(null);
    setActiveDatePreset(dueDateFrom || dueDateTo ? "custom" : "all");
    void loadReport(undefined, { from: dueDateFrom, to: dueDateTo });
  };

  const applyPreset = (
    preset: Exclude<DateFilterPreset, "custom">,
    range: DueDateRange,
  ) => {
    setDueDateFrom(range.from);
    setDueDateTo(range.to);
    setActiveDatePreset(preset);
    setDateFilterError(null);
    void loadReport(undefined, range);
  };

  const showAllDates = () => {
    setDueDateFrom("");
    setDueDateTo("");
    setActiveDatePreset("all");
    setDateFilterError(null);
    void loadReport();
  };

  if (!canAccessReport) {
    return (
      <section
        role="alert"
        className="mx-auto flex max-w-2xl items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950"
      >
        <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
        <div>
          <h1 className="font-bold">Không có quyền truy cập báo cáo</h1>
          <p className="mt-2 text-sm leading-6">
            Chỉ tài khoản có vai trò ADMIN hoặc Lãnh đạo cơ quan mới được xem
            báo cáo này.
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-br from-blue-950 via-blue-900 to-cyan-900 p-6 text-white sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-blue-50">
            <Shield className="h-4 w-4" aria-hidden="true" />
            Hệ thống quản lý công việc - UBND Phường Tân Khai
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Báo cáo công việc
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-blue-100" aria-live="polite">
            {lastUpdated
              ? `Cập nhật lúc ${lastUpdated.toLocaleString("vi-VN")}`
              : "Đang tải dữ liệu"}
          </p>
          <button
            type="button"
            onClick={() =>
              void loadReport(undefined, {
                from: dueDateFrom,
                to: dueDateTo,
              })
            }
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Làm mới
          </button>
        </div>
      </section>

      <section
        aria-label="Lọc báo cáo theo ngày đến hạn"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">
                Ngày bắt đầu
              </span>
              <input
                type="date"
                value={dueDateFrom}
                onChange={(event) => {
                  setDueDateFrom(event.target.value);
                  setActiveDatePreset("custom");
                  setDateFilterError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700">
                Ngày kết thúc
              </span>
              <input
                type="date"
                value={dueDateTo}
                onChange={(event) => {
                  setDueDateTo(event.target.value);
                  setActiveDatePreset("custom");
                  setDateFilterError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset("week", currentWeekRange())}
              disabled={isLoading}
              aria-pressed={activeDatePreset === "week"}
              className={presetButtonClass(activeDatePreset === "week")}
            >
              Theo tuần
            </button>
            <button
              type="button"
              onClick={() => applyPreset("month", currentMonthRange())}
              disabled={isLoading}
              aria-pressed={activeDatePreset === "month"}
              className={presetButtonClass(activeDatePreset === "month")}
            >
              Theo tháng
            </button>
            <button
              type="button"
              onClick={() => applyPreset("quarter", currentQuarterRange())}
              disabled={isLoading}
              aria-pressed={activeDatePreset === "quarter"}
              className={presetButtonClass(activeDatePreset === "quarter")}
            >
              Theo quý
            </button>
            <button
              type="button"
              onClick={showAllDates}
              disabled={isLoading}
              aria-pressed={activeDatePreset === "all"}
              className={presetButtonClass(activeDatePreset === "all")}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={applyDateFilter}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {isLoading && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Áp dụng
            </button>
          </div>
        </div>
        {dateFilterError && (
          <p role="alert" className="mt-3 text-sm text-rose-700">
            {dateFilterError}
          </p>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 sm:flex-row sm:items-center"
        >
          <p className="flex-1">{error}</p>
          <button
            type="button"
            onClick={() =>
              void loadReport(undefined, {
                from: dueDateFrom,
                to: dueDateTo,
              })
            }
            disabled={isLoading}
            className="shrink-0 font-semibold underline underline-offset-2 disabled:opacity-50"
          >
            Thử tải lại
          </button>
        </div>
      )}

      <section
        aria-label="Các chỉ số tổng quan"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {SUMMARY_CARDS.map(({ label, icon: Icon, color, href }, index) => {
          const value = [totals.total, active, totals.overdue, totals.completed][index];
          const cardContent = (
            <>
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${color}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <p className="text-2xl font-bold text-slate-900">
                  {isLoading ? (
                    <span className="inline-block h-7 w-10 animate-pulse rounded bg-slate-100" />
                  ) : error ? (
                    "—"
                  ) : (
                    formatNumber(value)
                  )}
                </p>
              </div>
            </>
          );
          const cardClassName =
            "flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

          return (
            href ? (
              <Link
                key={label}
                href={href}
                aria-label={`Xem danh sách công việc: ${label}`}
                className={`${cardClassName} transition hover:border-blue-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700`}
              >
                {cardContent}
              </Link>
            ) : (
              <article key={label} className={cardClassName}>
                {cardContent}
              </article>
            )
          );
        })}
      </section>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-100 px-5 py-5 sm:px-6">
            <h2 className="font-bold text-slate-900">Kết quả theo phòng ban</h2>
            <p className="mt-1 text-sm text-slate-500">
              {isLoading
                ? "Đang tải số liệu..."
                : `${formatNumber(rows.length)} phòng ban`}
            </p>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Phòng ban</th>
                  <th className="px-4 py-3 text-right font-semibold">Tổng</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Đang xử lý
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Hoàn thành
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Quá hạn</th>
                  <th className="px-5 py-3 font-semibold">
                    Tiến độ TB
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-16 text-center text-sm text-slate-500"
                    >
                      <LoaderCircle className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-600" />
                      Đang tổng hợp báo cáo...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-16 text-center text-sm text-slate-500"
                    >
                      Không thể tải dữ liệu báo cáo.
                    </td>
                  </tr>
                ) : rows.length ? (
                  rows.map((row, index) => (
                    <tr
                      key={`${row.organizationName}-${row.departmentName}-${index}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4 font-semibold text-slate-900">
                        {row.departmentName}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-slate-900">
                        {formatNumber(row.total)}
                      </td>
                      <td className="px-4 py-4 text-right text-slate-600">
                        <DepartmentTaskLink
                          row={row}
                          filters={{ statusGroup: "active" }}
                          label={`Xem công việc đang xử lý của ${row.departmentName}`}
                          className="rounded font-medium text-blue-700"
                        >
                          {formatNumber(
                            row.assigned + row.inProgress + row.pendingReview,
                          )}
                        </DepartmentTaskLink>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <DepartmentTaskLink
                          row={row}
                          filters={{ status: "COMPLETED" }}
                          label={`Xem công việc đã hoàn thành của ${row.departmentName}`}
                          className="rounded text-emerald-700"
                        >
                          {formatNumber(row.completed)}
                        </DepartmentTaskLink>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <DepartmentTaskLink
                          row={row}
                          filters={{ overdue: true }}
                          label={`Xem công việc quá hạn của ${row.departmentName}`}
                          className={`rounded ${
                            row.overdue
                              ? "font-semibold text-rose-700"
                              : "text-slate-600"
                          }`}
                        >
                          {formatNumber(row.overdue)}
                        </DepartmentTaskLink>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex min-w-28 items-center gap-2">
                          <div
                            className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
                            role="progressbar"
                            aria-label={`Tiến độ trung bình ${row.departmentName}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={row.averageProgress}
                          >
                            <div
                              className="h-full rounded-full bg-blue-600"
                              style={{ width: `${row.averageProgress}%` }}
                            />
                          </div>
                          <span className="w-10 shrink-0 text-right text-xs font-semibold text-slate-600">
                            {row.averageProgress.toLocaleString("vi-VN", {
                              maximumFractionDigits: 1,
                            })}
                            %
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-16 text-center text-sm text-slate-500"
                    >
                      Chưa có dữ liệu báo cáo công khai.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="font-bold text-slate-900">Trạng thái hoàn thành</h2>
          <p className="mt-1 text-xs text-slate-500">
            Số lượng công việc trong từng trạng thái
          </p>
          <div
            className="mt-3 h-48 w-full"
            aria-label="Biểu đồ tròn cơ cấu trạng thái công việc"
          >
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <LoaderCircle className="h-6 w-6 animate-spin text-blue-600" />
              </div>
            ) : statusChartTotal > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    formatter={(value) => formatNumber(Number(value))}
                  />
                  <Pie
                    data={statusChartData}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    outerRadius={78}
                    paddingAngle={2}
                    stroke="#ffffff"
                    strokeWidth={2}
                  >
                    {statusChartData.map(({ status }) => (
                      <Cell
                        key={status}
                        fill={STATUS_CHART_COLORS[status]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                {error
                  ? "Không thể tải dữ liệu trạng thái."
                  : "Chưa có dữ liệu trạng thái."}
              </div>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
            {statusChartData.map(({ status, label, count }) => (
              <div
                key={status}
                className="flex min-w-0 items-center gap-1.5 text-xs"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: STATUS_CHART_COLORS[status] }}
                />
                <span
                  className="min-w-0 flex-1 truncate text-slate-600"
                  title={label}
                >
                  {label}
                </span>
                <span className="shrink-0 font-semibold text-slate-800">
                  {isLoading || error ? "—" : formatNumber(count)}
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>
    </>
  );
}
