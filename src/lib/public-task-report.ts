export type DepartmentReportRow = {
  organizationName: string;
  departmentName: string;
  departmentId: string | null;
  total: number;
  new: number;
  assigned: number;
  inProgress: number;
  pendingReview: number;
  completed: number;
  cancelled: number;
  overdue: number;
  averageProgress: number;
};

const DEPARTMENT_ORDER = [
  "Công an phường",
  "Ban CHQS phường",
  "Phòng Văn hóa - Xã hội",
  "Phòng Kinh tế, Hạ tầng và Đô thị",
  "Văn phòng HĐND và UBND phường",
  "Trung tâm Phục vụ Hành chính công",
  "Trung tâm Dịch vụ tổng hợp",
];

const EMPTY_METRICS = {
  total: 0,
  new: 0,
  assigned: 0,
  inProgress: 0,
  pendingReview: 0,
  completed: 0,
  cancelled: 0,
  overdue: 0,
  averageProgress: 0,
};

export type ReportTaskLinkFilters = {
  departmentId?: string | null;
  status?: string;
  statusGroup?: string;
  overdue?: boolean;
};

export function buildReportTaskHref(
  filters: ReportTaskLinkFilters,
): string {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.statusGroup) params.set("statusGroup", filters.statusGroup);
  if (filters.overdue) params.set("overdue", "true");
  if (filters.departmentId) params.set("departmentId", filters.departmentId);
  return `/quan-tri/cong-viec/nhiem-vu?${params.toString()}`;
}

function normalizeDepartmentName(name: string) {
  return name
    .trim()
    .normalize("NFC")
    .toLocaleLowerCase("vi-VN")
    .replaceAll("hoá", "hóa");
}

export function mergeDepartmentReportRows(
  reportRows: DepartmentReportRow[],
): DepartmentReportRow[] {
  return DEPARTMENT_ORDER.map((departmentName) => {
    const normalizedName = normalizeDepartmentName(departmentName);
    const matchingRows = reportRows.filter(
      (row) => normalizeDepartmentName(row.departmentName) === normalizedName,
    );
    const total = matchingRows.reduce((sum, row) => sum + row.total, 0);

    return {
      organizationName: matchingRows[0]?.organizationName ?? "",
      departmentName,
      departmentId:
        matchingRows.find((row) => row.departmentId)?.departmentId ?? null,
      total,
      new: matchingRows.reduce((sum, row) => sum + row.new, 0),
      assigned: matchingRows.reduce((sum, row) => sum + row.assigned, 0),
      inProgress: matchingRows.reduce((sum, row) => sum + row.inProgress, 0),
      pendingReview: matchingRows.reduce(
        (sum, row) => sum + row.pendingReview,
        0,
      ),
      completed: matchingRows.reduce((sum, row) => sum + row.completed, 0),
      cancelled: matchingRows.reduce((sum, row) => sum + row.cancelled, 0),
      overdue: matchingRows.reduce((sum, row) => sum + row.overdue, 0),
      averageProgress: total
        ? matchingRows.reduce(
            (sum, row) => sum + row.averageProgress * row.total,
            0,
          ) / total
        : EMPTY_METRICS.averageProgress,
    };
  });
}
