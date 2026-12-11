import type { Metadata } from "next";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import PublicTaskReports from "./PublicTaskReports";

export const metadata: Metadata = {
  title: "Báo cáo công việc",
  description:
    "Báo cáo tổng hợp tình hình, tiến độ và kết quả xử lý công việc.",
};

export default function PublicTaskReportsPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">

      <div className="mx-auto max-w-7xl space-y-6 px-5 py-6 sm:px-6 sm:py-6">
        <ProtectedRoute>
          <PublicTaskReports />
        </ProtectedRoute>
      </div>

      <footer className="border-t border-slate-200 bg-white px-5 py-6 text-center text-xs text-slate-500 sm:px-8">
        © 2026 UBND Phường Tân Khai. Hệ thống quản lý công việc.
      </footer>
    </main>
  );
}
