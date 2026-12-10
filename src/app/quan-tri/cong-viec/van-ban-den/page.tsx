import type { Metadata } from "next";
import AdminLayout from "@/components/layout/AdminLayout";
import IncomingDocuments from "@/components/layout/cong-viec/van-ban-den/IncomingDocuments";

export const metadata: Metadata = {
  title: "Văn bản đến",
};

export default function IncomingDocumentsPage() {
  return (
    <AdminLayout
      title="Văn bản đến"
      description="Văn bản được hiển thị theo cơ quan, lĩnh vực và luồng phân công của tài khoản."
      requiredPermission="DOCUMENT_VIEW"
    >
      <IncomingDocuments direction="INCOMING" />
    </AdminLayout>
  );
}
