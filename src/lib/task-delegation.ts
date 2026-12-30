export function canDelegateTask(options: {
  hasPermission: boolean;
  isDepartmentLeader: boolean;
  isOrganizationLeader: boolean;
  isMultiDepartment: boolean;
  hasRoute: boolean;
  routeType: string;
  routeStatus: string;
  workStatus: string;
  responsibleUserId: string;
}): boolean {
  if (!options.hasPermission) return false;
  const departmentLeaderWorkflow = options.isMultiDepartment
    ? options.hasRoute && options.routeStatus === "ACCEPTED" &&
      ["ASSIGNED", "IN_PROGRESS"].includes(options.workStatus)
    : options.routeType === "DEPARTMENT" &&
      ["ASSIGNED", "IN_PROGRESS"].includes(options.workStatus);
  const organizationLeaderWorkflow = options.isMultiDepartment
    ? options.hasRoute && ["PENDING", "ACCEPTED"].includes(options.routeStatus)
    : options.routeType === "DEPARTMENT";
  return (options.isDepartmentLeader && departmentLeaderWorkflow) ||
    (options.isOrganizationLeader && organizationLeaderWorkflow &&
      options.workStatus === "ASSIGNED" && !options.responsibleUserId);
}
