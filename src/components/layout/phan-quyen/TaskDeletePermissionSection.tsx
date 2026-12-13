"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/lib/auth/api";

type TaskDeletePermission = {
  userId: string;
  username: string;
  fullName: string;
  jobTitle: string;
  departmentName: string;
  isActive: boolean;
  isLocked: boolean;
  rolePermission: boolean;
  override: boolean | null;
  hasTaskDeletePermission: boolean;
};

function unwrapData(value: unknown): unknown {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: unknown }).data;
  }
  return value;
}

function normalizeList(value: unknown): unknown[] {
  const unwrapped = unwrapData(value);
  if (Array.isArray(unwrapped)) return unwrapped;
  if (
    unwrapped &&
    typeof unwrapped === "object" &&
    "items" in unwrapped &&
    Array.isArray((unwrapped as { items: unknown }).items)
  ) {
    return (unwrapped as { items: unknown[] }).items;
  }
  throw new Error("API không trả về danh sách quyền xóa nhiệm vụ hợp lệ.");
}

function normalizePermission(value: unknown): TaskDeletePermission {
  if (!value || typeof value !== "object") {
    throw new Error("Dữ liệu quyền xóa nhiệm vụ không hợp lệ.");
  }
  const record = value as Record<string, unknown>;
  const userId = record.userId;
  const override = record.override;
  const department =
    record.department && typeof record.department === "object"
      ? (record.department as Record<string, unknown>)
      : null;

  if (
    (typeof userId !== "string" && typeof userId !== "number") ||
    typeof record.username !== "string" ||
    typeof record.fullName !== "string" ||
    typeof record.isActive !== "boolean" ||
    typeof record.isLocked !== "boolean" ||
    typeof record.rolePermission !== "boolean" ||
    (override !== null && typeof override !== "boolean") ||
    typeof record.hasTaskDeletePermission !== "boolean"
  ) {
    throw new Error("Dữ liệu quyền xóa nhiệm vụ thiếu thông tin bắt buộc.");
  }

  return {
    userId: String(userId),
    username: record.username,
    fullName: record.fullName,
    jobTitle:
      typeof record.jobTitle === "string"
        ? record.jobTitle
        : typeof record.job_title === "string"
          ? record.job_title
          : "",
    departmentName:
      typeof record.departmentName === "string"
        ? record.departmentName
        : typeof record.department_name === "string"
          ? record.department_name
          : typeof department?.name === "string"
            ? department.name
            : typeof department?.departmentName === "string"
              ? department.departmentName
              : typeof department?.department_name === "string"
                ? department.department_name
                : "",
    isActive: record.isActive,
    isLocked: record.isLocked,
    rolePermission: record.rolePermission,
    override,
    hasTaskDeletePermission: record.hasTaskDeletePermission,
  };
}

function getUserDetails(
  value: unknown,
): { userId: string; jobTitle: string; departmentName: string } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const userId = record.id ?? record.userId ?? record.user_id;
  if (typeof userId !== "string" && typeof userId !== "number") return null;

  const department =
    record.department && typeof record.department === "object"
      ? (record.department as Record<string, unknown>)
      : null;
  const departmentName =
    record.departmentName ??
    record.department_name ??
    department?.name ??
    department?.departmentName ??
    department?.department_name;

  return {
    userId: String(userId),
    jobTitle:
      typeof (record.jobTitle ?? record.job_title) === "string"
        ? String(record.jobTitle ?? record.job_title)
        : "",
    departmentName:
      typeof departmentName === "string" ? departmentName : "",
  };
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function TaskDeletePermissionSection() {
  const [accounts, setAccounts] = useState<TaskDeletePermission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");

  const loadPermissions = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await apiRequest<unknown>("/task-delete-permissions");
      const loadedAccounts = normalizeList(result).map(normalizePermission);
      if (
        loadedAccounts.some(
          (account) => !account.jobTitle || !account.departmentName,
        )
      ) {
        try {
          const usersResult = await apiRequest<unknown>("/users");
          const userDetails = new Map(
            normalizeList(usersResult)
              .map(getUserDetails)
              .filter(
                (
                  user,
                ): user is {
                  userId: string;
                  jobTitle: string;
                  departmentName: string;
                } => user !== null,
              )
              .map((user) => [user.userId, user] as const),
          );
          for (const account of loadedAccounts) {
            const details = userDetails.get(account.userId);
            account.jobTitle ||= details?.jobTitle ?? "";
            account.departmentName ||= details?.departmentName ?? "";
          }
        } catch (requestError) {
          setError(
            `Đã tải quyền nhưng không thể tải thông tin phòng ban: ${getErrorMessage(
              requestError,
              "lỗi không xác định.",
            )}`,
          );
        }
      }
      setAccounts(loadedAccounts);
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          "Không thể tải quyền xóa nhiệm vụ của các tài khoản.",
        ),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadPermissions());
  }, [loadPermissions]);

  const searchResults = useMemo(() => {
    const searchTerm = keyword.trim().toLocaleLowerCase("vi");
    if (!searchTerm) return accounts;
    return accounts.filter((account) =>
      `${account.fullName} ${account.username}`
        .toLocaleLowerCase("vi")
        .includes(searchTerm),
    );
  }, [accounts, keyword]);
  const accountsWithDeletePermission = accounts.filter(
    (account) => account.hasTaskDeletePermission,
  );
  const accountsToGrantPermission = searchResults.filter(
    (account) => !account.hasTaskDeletePermission,
  );

  const updatePermission = async (
    account: TaskDeletePermission,
    enabled: boolean,
  ) => {
    setPendingUserId(account.userId);
    setError(null);
    try {
      await apiRequest<unknown>(
        `/task-delete-permissions/${encodeURIComponent(account.userId)}`,
        {
          method: "PUT",
          body: JSON.stringify({ enabled }),
        },
      );
      setAccounts((current) =>
        current.map((item) =>
          item.userId === account.userId
            ? {
                ...item,
                override: enabled,
                hasTaskDeletePermission: enabled,
              }
            : item,
        ),
      );
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          "Không thể cập nhật quyền xóa nhiệm vụ.",
        ),
      );
    } finally {
      setPendingUserId(null);
    }
  };

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-blue-700" />
            Quyền xóa nhiệm vụ theo tài khoản
          </h2>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label>
            <span className="relative block sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="Tên hoặc tên đăng nhập..."
                className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10"
              />
            </span>
          </label>
          <button
            type="button"
            onClick={() => void loadPermissions()}
            disabled={isLoading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Tải lại
          </button>
        </div>
      </div>

      {keyword.trim() && !isLoading && (
        <div className="border-b border-slate-200 px-5 py-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">
            Cấp quyền xóa nhiệm vụ:
          </p>
          {searchResults.length === 0 ? (
            <p className="text-sm text-slate-500">
              Không tìm thấy tài khoản phù hợp.
            </p>
          ) : accountsToGrantPermission.length === 0 ? (
            <p className="text-sm text-slate-500">
              Các tài khoản bên dưới đã có quyền xóa nhiệm vụ.
            </p>
          ) : (
            <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
              {accountsToGrantPermission.map((account) => (
                <div
                  key={account.userId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800">
                      {account.fullName}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      @{account.username}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={pendingUserId !== null}
                    onClick={() => void updatePermission(account, true)}
                    className="flex-none rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Cấp quyền
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-4 font-semibold">Tài khoản</th>
              <th className="px-5 py-4 font-semibold">Phòng ban</th>
              <th className="px-5 py-4 font-semibold">Trạng thái tài khoản</th>
              <th className="px-5 py-4 text-right font-semibold">
                Quyền xóa nhiệm vụ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-5 py-12 text-center text-slate-500">
                  Đang tải quyền xóa nhiệm vụ...
                </td>
              </tr>
            ) : accountsWithDeletePermission.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-12 text-center text-slate-500">
                  Chưa có tài khoản nào được cấp quyền xóa nhiệm vụ.
                </td>
              </tr>
            ) : (
              accountsWithDeletePermission.map((account) => (
                <tr key={account.userId} className="hover:bg-slate-50/80">
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-900">
                      {account.fullName}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      @{account.username}
                    </p>
                  </td>
                  <td className="px-5 py-4 text-slate-600">
                    <p className="font-medium text-slate-800">
                      {account.jobTitle || "Chưa cập nhật chức vụ"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {account.departmentName || "Chưa phân công"}
                    </p>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          account.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {account.isActive ? "Hoạt động" : "Ngừng hoạt động"}
                      </span>
                      {account.isLocked && (
                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                          Đã khóa
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <label className="flex justify-end">
                      <span className="sr-only">
                        Thu hồi quyền xóa nhiệm vụ cho {account.fullName}
                      </span>
                      <input
                        type="checkbox"
                        role="switch"
                        checked
                        disabled={pendingUserId !== null}
                        onChange={() => void updatePermission(account, false)}
                        className="h-5 w-5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </label>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {!isLoading && accountsWithDeletePermission.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Hiển thị {accountsWithDeletePermission.length} tài khoản
        </div>
      )}
    </section>
  );
}
