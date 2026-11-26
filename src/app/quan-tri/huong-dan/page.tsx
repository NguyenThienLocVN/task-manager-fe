import type { Metadata } from "next";
import AdminLayout from "@/components/layout/AdminLayout";
import GuideCenter from "@/components/layout/huong-dan/GuideCenter";

export const metadata: Metadata = {
  title: "Hướng dẫn",
};

export default function GuidePage() {
  return (
    <AdminLayout
      title="Hướng dẫn"
      description="Tài liệu, video hướng dẫn và các cập nhật mới của hệ thống."
    >
      <GuideCenter />
    </AdminLayout>
  );
}
