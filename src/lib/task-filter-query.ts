export type TaskFilterQuery = {
  status?: string;
  overdue?: "all" | "true" | "false";
  departmentId?: string;
};

export function buildTaskFilterQuery(filters: TaskFilterQuery): string {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.overdue && filters.overdue !== "all") {
    params.set("overdue", filters.overdue);
  }
  if (filters.departmentId) {
    params.set("departmentId", filters.departmentId);
  }
  return params.size ? `?${params.toString()}` : "";
}
