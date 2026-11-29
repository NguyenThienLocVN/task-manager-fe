import { readLegacyOffice } from "./legacy-office-preview";

globalThis.addEventListener("message", async (event: MessageEvent<{ data: ArrayBuffer; kind: "doc" | "xls" }>) => {
  try {
    const preview = await readLegacyOffice(event.data.data, event.data.kind);
    globalThis.postMessage({ preview }, { transfer: [] });
  } catch {
    globalThis.postMessage({ error: true }, { transfer: [] });
  }
});
