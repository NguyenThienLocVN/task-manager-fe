import { Suspense } from "react";
import type { Metadata } from "next";
import AdminLayout from "@/components/layout/AdminLayout";
import TaskWorkspace from "@/components/layout/cong-viec/nhiem-vu/TaskWorkspace";

export const metadata: Metadata = {
  title: "Nhiệm vụ",
};

type TaskPageSearchParams = {
  status?: string | string[];
  statusGroup?: string | string[];
  departmentId?: string | string[];
  overdue?: string | string[];
};

async function TaskWorkspaceFromSearchParams({
  searchParams,
}: {
  searchParams: Promise<TaskPageSearchParams>;
}) {
  const params = await searchParams;
  const singleValue = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : undefined;
  const initialFilters = {
    status: singleValue(params.status),
    statusGroup: singleValue(params.statusGroup),
    departmentId: singleValue(params.departmentId),
    overdue: singleValue(params.overdue),
  };

  return (
    <TaskWorkspace
      key={JSON.stringify(initialFilters)}
      initialFilters={initialFilters}
    />
  );
}

export default function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TaskPageSearchParams>;
}) {
  return (
    <AdminLayout
      title="Nhiệm vụ"
      description="Theo dõi nhiệm vụ được giao, người phụ trách và tiến độ xử lý."
    >
      <Suspense
        fallback={
          <div
            role="status"
            className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500"
          >
            Đang tải danh sách công việc...
          </div>
        }
      >
        <TaskWorkspaceFromSearchParams searchParams={searchParams} />
      </Suspense>
    </AdminLayout>
  );
}
