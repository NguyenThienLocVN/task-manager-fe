export function canSendTaskReminder(
  hasPermission: boolean,
  roles: ReadonlySet<string>,
  isAssigningUser: boolean,
): boolean {
  return hasPermission &&
    (isAssigningUser || roles.has("LANH_DAO_PHONG") || roles.has("LANH_DAO_CO_QUAN"));
}
