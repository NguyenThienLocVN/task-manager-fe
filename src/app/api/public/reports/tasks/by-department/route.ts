import { proxyPublicGet } from "@/lib/auth/server";
import { NextRequest } from "next/server";

export function GET(request: NextRequest) {
  return proxyPublicGet(
    "/public/reports/tasks/by-department",
    request.nextUrl.search,
  );
}
