export function departmentAssignment(
  departmentIds: string[],
  mainDepartmentId: string,
): { departmentIds: string[]; mainDepartmentId: string } | { error: string } {
  if (!departmentIds.length) return { error: "Vui lòng chọn phòng ban nhận việc." };
  if (new Set(departmentIds).size !== departmentIds.length) {
    return { error: "Phòng ban nhận việc không được trùng lặp." };
  }
  if (!mainDepartmentId || !departmentIds.includes(mainDepartmentId)) {
    return { error: "Vui lòng chọn phòng phụ trách chính trong các phòng nhận việc." };
  }
  return { departmentIds, mainDepartmentId };
}

export function departmentRoleLabel(value: unknown): string {
  if (value === "MAIN") return "Phụ trách chính";
  if (value === "COORDINATE") return "Phối hợp";
  return typeof value === "string" && value.trim() ? value : "Chưa xác định";
}
