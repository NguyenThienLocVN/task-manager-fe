export type TaskAlertRecipientType = "RESPONSIBLE" | "DEPARTMENT_LEADER";

export type TaskAlertRecipient = {
  id: string;
  isActive?: boolean;
  isLocked?: boolean;
  departmentId?: string;
  roles?: readonly string[];
};

function readNonNegativeCount(value: unknown): number | null {
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

export function readTaskAlertSentCount(value: Record<string, unknown>): number {
  return readNonNegativeCount(
    value.recipient_method_sent_count ?? value.recipientMethodSentCount,
  ) ?? 0;
}

export function readTaskAlertAttemptNumber(
  value: Record<string, unknown>,
): number | null {
  const attemptNumber = readNonNegativeCount(
    value.attempt_number ?? value.attemptNumber,
  );
  return attemptNumber && attemptNumber > 0 ? attemptNumber : null;
}

export function readTaskAlertAttemptCount(
  value: Record<string, unknown>,
): number | null {
  return readNonNegativeCount(
    value.task_attempt_count ??
      value.taskAttemptCount ??
      value.recipient_method_attempt_count ??
      value.recipientMethodAttemptCount,
  );
}

function normalizedRole(role: string): string {
  return role
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function hasTaskAlertRole(
  roles: ReadonlySet<string>,
  expected: string,
): boolean {
  return [...roles].some((role) => normalizedRole(role) === expected);
}

export function canSendTaskAlerts(
  roles: ReadonlySet<string>,
  isActive: boolean | undefined,
  isLocked: boolean | undefined,
): boolean {
  return (
    (hasTaskAlertRole(roles, "LANH_DAO_CO_QUAN") ||
      hasTaskAlertRole(roles, "LANH_DAO_PHONG")) &&
    isActive !== false &&
    isLocked !== true
  );
}

export function getTaskAlertRecipients<T extends TaskAlertRecipient>(
  users: readonly T[],
  options: {
    recipientType: TaskAlertRecipientType;
    responsibleUserId: string;
    departmentId: string;
    senderRoles: ReadonlySet<string>;
  },
): T[] {
  const eligibleUsers = users.filter(
    (person) => person.isActive !== false && person.isLocked !== true,
  );

  if (options.recipientType === "RESPONSIBLE") {
    return options.responsibleUserId
      ? eligibleUsers.filter((person) => {
          if (person.id !== options.responsibleUserId) return false;
          if (!hasTaskAlertRole(options.senderRoles, "LANH_DAO_PHONG")) return true;
          if (
            person.departmentId &&
            options.departmentId &&
            person.departmentId !== options.departmentId
          ) {
            return false;
          }
          return !person.roles?.length ||
            person.roles.some(
              (role) => normalizedRole(role) === "CHUYEN_VIEN",
            );
        })
      : [];
  }

  return hasTaskAlertRole(options.senderRoles, "LANH_DAO_CO_QUAN") &&
    options.departmentId
    ? eligibleUsers.filter(
        (person) =>
          person.departmentId === options.departmentId &&
          person.roles?.some(
            (role) => normalizedRole(role) === "LANH_DAO_PHONG",
          ),
      )
    : [];
}
