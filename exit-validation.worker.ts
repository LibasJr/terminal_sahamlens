import { exitValidation } from "./exitValidation.ts";

self.onmessage = async () => {
  try {
    const [archive, journal] = await Promise.all([
      fetch("/api/history-lab", { cache: "no-store" }),
      fetch("/api/admin/signal-journal", { cache: "no-store" }),
    ]);
    const data = await archive.json();
    if (!archive.ok) throw Error(data.detail || "Arsip harga belum tersedia.");
    if (!journal.ok) throw Error("Jurnal sinyal belum bisa dibaca.");
    self.postMessage({ report: exitValidation(data, await journal.json()) });
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error
          ? error.message
          : "Validasi belum bisa dihitung.",
    });
  }
};
