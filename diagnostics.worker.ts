import { diagnostics } from "./diagnostics.ts";

self.onmessage = async () => {
  try {
    const [response, archive] = await Promise.all([
      fetch("/api/history-lab", { cache: "no-store" }),
      fetch("/api/admin/fundamental-history", { cache: "no-store" }),
    ]);
    const data = await response.json();
    if (!response.ok) throw Error(data.detail || "Arsip tidak tersedia.");
    if (!archive.ok) throw Error("Arsip fundamental belum bisa dibaca.");
    self.postMessage({ result: diagnostics(data, (await archive.json()).rows) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Pemeriksaan gagal." });
  }
};
