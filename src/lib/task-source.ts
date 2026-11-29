const FILE_MIME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const TASK_FILE_MAX_SIZE = 25 * 1024 * 1024;
export const TASK_FILE_ACCEPT = [
  ...Object.keys(FILE_MIME_TYPES).map((extension) => `.${extension}`),
  ...new Set(Object.values(FILE_MIME_TYPES)),
].join(",");

export function taskFileError(file: File): "type" | "size" | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!Object.hasOwn(FILE_MIME_TYPES, extension)) return "type";
  if (file.size > TASK_FILE_MAX_SIZE) return "size";
  return null;
}

type TaskCreateFields = {
  title: string;
  description: string;
  documentId: string | null;
  organizationId: string;
  startDate: string | null;
  dueDate: string;
  priority: number;
  isImportant: boolean;
  isConfidential: boolean;
  departmentIds?: string[];
  mainDepartmentId?: string;
};

export function taskCreateBody(fields: TaskCreateFields, file: File | null): string | FormData {
  if (!file) return JSON.stringify(fields);
  if (fields.documentId) throw new Error("Không thể vừa chọn văn bản đến vừa tải tệp nguồn.");
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) body.append(key, item);
    } else {
      body.append(key, String(value));
    }
  }
  body.append("file", file);
  return body;
}
