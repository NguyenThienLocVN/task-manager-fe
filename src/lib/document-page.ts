function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function numericValue(value: unknown, fallback: number): number {
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : fallback;
}

export function normalizeDocumentPage(value: unknown, requestedPage: number, requestedPageSize: number) {
  const root = asRecord(value);
  const payload = root && "data" in root ? root.data : value;
  const data = asRecord(payload);
  const metadata = asRecord(data?.meta ?? root?.meta ?? data?.pagination ?? root?.pagination);
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.results)
        ? data.results
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(root?.items)
            ? root.items
            : Array.isArray(root?.results)
              ? root.results
              : [];
  const hasItems =
    Array.isArray(payload) ||
    Array.isArray(data?.items) ||
    Array.isArray(data?.results) ||
    Array.isArray(data?.data) ||
    Array.isArray(root?.items) ||
    Array.isArray(root?.results);
  const page = numericValue(
    data?.page ?? data?.currentPage ?? data?.current_page ??
      metadata?.page ?? metadata?.currentPage ?? metadata?.current_page ??
      root?.page ?? root?.currentPage ?? root?.current_page,
    requestedPage,
  );
  const pageSize = numericValue(
    data?.limit ?? data?.pageSize ?? data?.page_size ?? data?.perPage ??
      metadata?.limit ?? metadata?.pageSize ?? metadata?.page_size ??
      metadata?.perPage ?? root?.limit ?? root?.pageSize ?? root?.page_size ??
      root?.perPage,
    requestedPageSize,
  );
  const rawTotal =
    data?.total ?? data?.totalCount ?? data?.total_count ?? data?.totalItems ??
    data?.total_items ?? data?.count ?? metadata?.total ??
    metadata?.totalCount ?? metadata?.total_count ?? metadata?.totalItems ??
    metadata?.total_items ?? root?.total ?? root?.totalCount ??
    root?.total_count ?? root?.totalItems ?? root?.total_items ?? root?.count;
  const hasTotal = rawTotal !== undefined && rawTotal !== null;
  const total = numericValue(rawTotal, items.length);
  return { items, hasItems, total, hasTotal, page, pageSize };
}

export async function loadIncomingDocumentItems(
  fetchPage: (page: number, limit: number) => Promise<unknown>,
): Promise<unknown[]> {
  const limit = 100;
  const items: unknown[] = [];
  const seenIds = new Set<string>();
  for (let page = 1; ; page += 1) {
    const result = normalizeDocumentPage(await fetchPage(page, limit), page, limit);
    if (!result.hasItems) throw new Error("API không trả về danh sách văn bản đến hợp lệ.");
    if (!result.items.length) {
      if (result.hasTotal && items.length < result.total) {
        throw new Error("Danh sách văn bản đến chưa tải đầy đủ.");
      }
      return items;
    }
    for (const item of result.items) {
      const id = asRecord(item)?.id;
      if ((typeof id !== "string" && typeof id !== "number") || seenIds.has(String(id))) {
        throw new Error("API trả về văn bản đến trùng lặp hoặc thiếu mã định danh.");
      }
      seenIds.add(String(id));
      items.push(item);
    }
    if (result.hasTotal ? items.length >= result.total : result.items.length < limit) return items;
  }
}
