"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  FileText,
  Headset,
  LoaderCircle,
  Pencil,
  Phone,
  Plus,
  Save,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/auth/api";
import FilePreviewModal from "@/components/common/FilePreviewModal";

type GuideUpdate = {
  id: string;
  version: string;
  title: string;
  content: string;
  releasedAt: string | null;
  createdAt: string;
};

type GuideUpdateForm = Pick<GuideUpdate, "version" | "title" | "content"> & {
  releasedAt: string;
};

const EMPTY_FORM: GuideUpdateForm = {
  version: "",
  title: "",
  content: "",
  releasedAt: "",
};
const GUIDE_PDF_URL = process.env.NEXT_PUBLIC_GUIDE_PDF_URL?.trim() ?? "";
const GUIDE_DOCUMENT = {
  path: "/hdsd-he-thong-qlcv-ptk.pdf",
  name: "Tài liệu hướng dẫn",
  filename: "hdsd-he-thong-qlcv-ptk.pdf",
};
const GUIDE_YOUTUBE_URL = "https://www.youtube.com/watch?v=N-K5Hhd-qdg";
const fieldClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readUpdates(value: unknown): GuideUpdate[] {
  if (!Array.isArray(value)) {
    throw new Error("API không trả về danh sách nhật ký cập nhật hợp lệ.");
  }

  return value.map((value) => {
    const item = asRecord(value);
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.version !== "string" ||
      typeof item.title !== "string" ||
      typeof item.content !== "string" ||
      (item.releasedAt !== null && typeof item.releasedAt !== "string") ||
      typeof item.createdAt !== "string"
    ) {
      throw new Error("Dữ liệu nhật ký cập nhật không hợp lệ.");
    }

    return {
      id: item.id,
      version: item.version,
      title: item.title,
      content: item.content,
      releasedAt: item.releasedAt,
      createdAt: item.createdAt,
    };
  });
}

function youtubeEmbedUrl(value: string): string {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const isYoutubeHost =
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtu.be";
    if (!isYoutubeHost) return "";

    const videoId =
      host === "youtu.be"
        ? url.pathname.split("/").filter(Boolean)[0]
        : url.searchParams.get("v") ??
          url.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/)?.[1];
    return videoId ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}` : "";
  } catch {
    return "";
  }
}

function formatDate(value: string): string {
  if (!value) return "Ngày cập nhật chưa xác định";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Ngày cập nhật chưa xác định";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function toLocalDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Đã xảy ra lỗi.";
}

export default function GuideCenter() {
  const { user } = useAuth();
  const isAdmin = (user?.roles ?? []).some((role) =>
    (typeof role === "string" ? role : role?.name ?? "")
      .trim()
      .toUpperCase() === "ADMIN",
  );
  const [updates, setUpdates] = useState<GuideUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<GuideUpdate | null>(null);
  const [form, setForm] = useState<GuideUpdateForm>(EMPTY_FORM);
  const [preview, setPreview] = useState<"pdf" | "video" | null>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (preview && (preview !== "pdf" || GUIDE_PDF_URL) && !previewDialog.current?.open) {
      previewDialog.current?.showModal();
    }
  }, [preview]);

  const closePreview = useCallback(() => setPreview(null), []);

  const loadUpdates = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setUpdates(readUpdates(await apiRequest<unknown>("/app-updates")));
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadUpdates(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadUpdates]);

  const startCreate = () => {
    if (!isAdmin) return;
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
    setError("");
    setStatus("");
  };

  const startEdit = (update: GuideUpdate) => {
    if (!isAdmin) return;
    setEditing(update);
    setForm({
      version: update.version,
      title: update.title,
      content: update.content,
      releasedAt: toLocalDate(update.releasedAt),
    });
    setFormOpen(true);
    setError("");
    setStatus("");
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  };

  const saveUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) {
      setError("Bạn không có quyền quản lý nhật ký cập nhật.");
      return;
    }
    const payload = {
      version: form.version.trim(),
      title: form.title.trim(),
      content: form.content.trim(),
    };
    if (!payload.version || !payload.title || !payload.content) {
      setError("Vui lòng nhập phiên bản, tiêu đề và nội dung cập nhật.");
      return;
    }
    const releaseDate = form.releasedAt
      ? new Date(`${form.releasedAt}T00:00:00`)
      : null;
    if (releaseDate && Number.isNaN(releaseDate.getTime())) {
      setError("Ngày phát hành không hợp lệ.");
      return;
    }
    const releasedAt = releaseDate ? releaseDate.toISOString() : null;
    const body =
      editing && form.releasedAt === toLocalDate(editing.releasedAt)
        ? payload
        : { ...payload, releasedAt };

    setSaving(true);
    setError("");
    setStatus("");
    try {
      if (editing) {
        await apiRequest(
          `/app-updates/${encodeURIComponent(editing.id)}`,
          { method: "PATCH", body: JSON.stringify(body) },
        );
        setStatus("Đã cập nhật nhật ký.");
      } else {
        await apiRequest("/app-updates", {
          method: "POST",
          body: JSON.stringify(body),
        });
        setStatus("Đã thêm nhật ký cập nhật.");
      }
      closeForm();
      await loadUpdates();
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSaving(false);
    }
  };

  const deleteUpdate = async (update: GuideUpdate) => {
    if (!isAdmin) {
      setError("Bạn không có quyền quản lý nhật ký cập nhật.");
      return;
    }
    if (!window.confirm(`Xóa nội dung cập nhật "${update.title}"?`)) return;
    setDeletingId(update.id);
    setError("");
    setStatus("");
    try {
      await apiRequest(`/app-updates/${encodeURIComponent(update.id)}`, {
        method: "DELETE",
      });
      setStatus("Đã xóa nhật ký cập nhật.");
      await loadUpdates();
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setDeletingId(null);
    }
  };

  const embedUrl = youtubeEmbedUrl(GUIDE_YOUTUBE_URL);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(17rem,1fr)_minmax(0,5fr)] lg:items-start">
      <div className="grid min-w-0 gap-5">
        <section aria-label="Tài liệu và video hướng dẫn" className="grid gap-3">
          <button
            type="button"
            onClick={() => setPreview("pdf")}
            className="flex w-full items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-left text-sm font-semibold text-white hover:bg-blue-800"
          >
            <FileText className="h-4 w-4 shrink-0" />
            Xem tài liệu hướng dẫn
          </button>
          <button
            type="button"
            onClick={() => setPreview("video")}
            className="flex w-full items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-left text-sm font-semibold text-white hover:bg-red-700"
          >
            <Video className="h-4 w-4 shrink-0" />
            Xem video hướng dẫn
          </button>
        </section>

        <aside className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="flex items-center bg-blue-50 px-5 py-5 text-blue-800">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-200 text-blue-800">
              <Headset className="h-6 w-6" />
            </div>
            <h2 className="ml-2 text-lg font-bold">Liên hệ kỹ thuật</h2>
          </div>
          <div className="space-y-2 p-5">
            <a
              href="tel:0815131419"
              className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 transition hover:border-blue-200 hover:bg-blue-50"
            >
              <Phone className="h-4 w-4 shrink-0 text-blue-700" />
              <span className="min-w-0 text-sm font-semibold text-slate-800">
                Ms Thu - 0815 131 419
              </span>
            </a>
            <a
              href="tel:0968987829"
              className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 transition hover:border-blue-200 hover:bg-blue-50"
            >
              <Phone className="h-4 w-4 shrink-0 text-blue-700" />
              <span className="min-w-0 text-sm font-semibold text-slate-800">
                Mr.Lộc - 0968 987 829
              </span>
            </a>
          </div>
        </aside>
      </div>

      <div className="grid min-w-0 gap-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <CalendarDays className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-semibold text-slate-900">Nhật ký cập nhật</h2>
                <p className="text-sm text-slate-500">
                  Các tính năng và thay đổi mới của hệ thống
                </p>
              </div>

            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                Thêm cập nhật
              </button>
            )}
          </header>

          {status && (
            <p role="status" className="border-b border-emerald-100 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="flex items-center gap-2 border-b border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          {formOpen && isAdmin && (
            <form onSubmit={saveUpdate} className="space-y-4 border-b border-slate-100 bg-slate-50/70 p-5">
              <h3 className="font-semibold text-slate-900">
                {editing ? "Chỉnh sửa cập nhật" : "Thêm cập nhật mới"}
              </h3>
              <label className="block text-sm font-medium text-slate-700">
                Phiên bản *
                <input
                  required
                  maxLength={50}
                  value={form.version}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, version: event.target.value }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Tiêu đề *
                <input
                  required
                  maxLength={255}
                  value={form.title}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, title: event.target.value }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Nội dung cập nhật *
                <textarea
                  required
                  rows={4}
                  value={form.content}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      content: event.target.value,
                    }))
                  }
                  className={fieldClass}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Ngày phát hành
                <input
                  type="date"
                  value={form.releasedAt}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, releasedAt: event.target.value }))
                  }
                  className={fieldClass}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {saving ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {editing ? "Lưu thay đổi" : "Đăng cập nhật"}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-slate-500">
              <LoaderCircle className="h-5 w-5 animate-spin" />
              Đang tải nhật ký cập nhật...
            </div>
          ) : updates.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <BookOpen className="mx-auto mb-3 h-9 w-9 text-slate-300" />
              <p className="font-medium text-slate-700">Chưa có nội dung cập nhật</p>
              <p className="mt-1 text-sm text-slate-500">
                Nhật ký tính năng mới sẽ được hiển thị tại đây.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-slate-100">
              {updates.map((update) => (
                <li key={update.id} className="flex gap-4 px-5 py-5">
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-600 ring-4 ring-blue-50" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-900">{update.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Phiên bản {update.version} ·{" "}
                          {update.releasedAt
                            ? `Phát hành ${formatDate(update.releasedAt)}`
                            : "Chưa phát hành"}
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Sửa ${update.title}`}
                            onClick={() => startEdit(update)}
                            className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa ${update.title}`}
                            onClick={() => void deleteUpdate(update)}
                            disabled={deletingId === update.id}
                            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                          >
                            {deletingId === update.id ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                      {update.content}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

      </div>

      {preview === "pdf" && !GUIDE_PDF_URL && (
        <FilePreviewModal file={GUIDE_DOCUMENT} onClose={closePreview} publicFile />
      )}

      <dialog
        ref={previewDialog}
        onClose={() => setPreview(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        aria-labelledby="guide-preview-title"
        className="m-auto h-[85vh] max-h-[85vh] w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/60"
      >
        {preview && (
          <div className="flex h-full flex-col">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <h2 id="guide-preview-title" className="font-semibold text-slate-900">
                {preview === "pdf" ? "Tài liệu hướng dẫn" : "Video hướng dẫn"}
              </h2>
              {preview === "pdf" && (
                <a
                  href={GUIDE_DOCUMENT.path}
                  download
                  className="ml-auto text-sm font-semibold text-blue-700 hover:underline"
                >
                  Tải tài liệu PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => previewDialog.current?.close()}
                aria-label="Đóng hướng dẫn"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className={`min-h-0 flex-1 ${preview === "video" ? "flex items-center bg-slate-950" : "bg-slate-50"}`}>
              {preview === "pdf" ? (
                GUIDE_PDF_URL ? (
                  <iframe
                    title="Tài liệu PDF hướng dẫn"
                    src={GUIDE_PDF_URL}
                    className="h-full w-full"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                    <BookOpen className="mb-3 h-10 w-10 text-slate-300" />
                    <p className="font-semibold text-slate-700">Chưa có tài liệu PDF</p>
                    <p className="mt-1 max-w-sm text-sm text-slate-500">
                      Tài liệu hướng dẫn sẽ hiển thị tại đây khi được cấu hình.
                    </p>
                  </div>
                )
              ) : embedUrl ? (
                <iframe
                  title="Video hướng dẫn hệ thống"
                  src={embedUrl}
                  className="aspect-video max-h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              ) : (
                <p className="w-full px-6 text-center text-sm text-white">
                  Link video hướng dẫn không hợp lệ.
                </p>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
