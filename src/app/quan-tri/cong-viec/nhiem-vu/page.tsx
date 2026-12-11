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

export default async function TasksPage({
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
    <AdminLayout
      title="Nhiệm vụ"
      description="Theo dõi nhiệm vụ được giao, người phụ trách và tiến độ xử lý."
    >
      <TaskWorkspace
        key={JSON.stringify(initialFilters)}
        initialFilters={initialFilters}
      />
    </AdminLayout>
  );
}
