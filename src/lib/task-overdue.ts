export function isTaskOverdue(dueDateValue: string, status: string): boolean {
  if (
    !dueDateValue ||
    ["COMPLETED", "CANCELLED"].includes(status.toUpperCase())
  ) {
    return false;
  }

  const dueDate = new Date(dueDateValue);
  if (Number.isNaN(dueDate.getTime())) return false;
  dueDate.setHours(23, 59, 59, 999);
  return dueDate.getTime() < Date.now();
}
