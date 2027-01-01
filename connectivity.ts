const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("lens-session") : null;
export function sessionChanged() {
  for (const key of ["lensFav", "lensPlansReal", "lens-report-v08", "lens-report-v08-history"]) {
    try { localStorage.removeItem(key); } catch { /* storage disabled */ }
  }
  channel?.postMessage("changed");
}
function reload() {
  document.getElementById("root")?.replaceChildren();
  location.reload();
}
if (channel) channel.onmessage = reload;
window.addEventListener("pageshow", event => { if (event.persisted) reload(); });
let frozen = false;
export function unavailable() {
  if (frozen) return;
  frozen = true;
  const root = document.getElementById("root");
  if (root) { root.hidden = true; root.inert = true; }
  const panel = document.createElement("div");
  panel.id = "lens-offline";
  panel.setAttribute("role", "alert");
  panel.textContent = "Koneksi terputus. Harga lama disembunyikan dan transaksi dinonaktifkan. ";
  const button = document.createElement("button");
  button.textContent = "Periksa koneksi dan muat ulang";
  button.onclick = () => void probe();
  panel.append(button);
  document.body.append(panel);
}
export function ready() { return !frozen && navigator.onLine; }
async function probe() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch("/api/health", {cache:"no-store",signal:controller.signal});
    if (!res.ok || !(await res.json()).online) throw Error();
    if (frozen && navigator.onLine) reload();
  } catch { unavailable(); } finally { clearTimeout(timer); }
}
if (location.protocol !== "file:") {
  window.addEventListener("offline", unavailable);
  window.addEventListener("online", () => void probe());
  if (!navigator.onLine) unavailable();
  setInterval(() => { if (!document.hidden) void probe(); }, 15000);
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", {updateViaCache:"none"}).catch(() => console.warn("PWA tidak aktif"));
}
