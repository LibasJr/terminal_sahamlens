import { diagnostics } from "./diagnostics.ts";

self.onmessage = async () => {
  try {
    const response = await fetch("/api/history-lab", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail || "Arsip tidak tersedia.");
    self.postMessage({ result: diagnostics(data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Pemeriksaan gagal." });
  }
};
