import { AdminJobs, AdminJournal } from "./AdminJournal";
import { AdminExitValidation } from "./AdminExitValidation";
import { AdminPaperExits } from "./PaperExitComparison";
import { AdminFundamentalHistory } from "./AdminFundamentalHistory";
import { AdminFundamentals, AdminValidation } from "./AdminValidation";
import { AdminInspection } from "./AdminInspection";
import { useEffect, useState } from "react";
import {
  Activity, CalendarClock, Database, Radio, RefreshCw, Server,
  ChartNoAxesCombined, FlaskConical, Wallet, ArrowUpRight,
} from "lucide-react";

type YahooSample = { at: number; ms: number; error: string | null };
type Snapshot = {
  as_of: number;
  server: { started_at: number; uptime: number };
  database: { ok: boolean; mode?: string; ms?: number };
  archive: {
    session: string | null; stocks: number; bars: number; aligned: number;
    last_checked: number | null; errors: Record<string, number>;
  } | null;
  yahoo: {
    requests: number; errors: number; last: YahooSample | null;
    last_success: number | null; last_error: YahooSample | null;
  };
  schedule: {
    active: boolean; hour: number; interval: number; next_at: number | null;
    running: boolean;
    job: {
      done: number; total: number; message: string; source?: string;
      started_at?: number; finished_at?: number; failures?: number;
    };
  };
};

const number = new Intl.NumberFormat("id-ID").format;
const dateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Jakarta",
});
const wib = (seconds?: number | null) => seconds ? dateTime.format(seconds * 1000) + " WIB" : "—";
const uptime = (seconds: number) => {
  if (seconds < 60) return number(seconds) + " detik";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? hours + " jam " + minutes + " menit" : minutes + " menit";
};

export function AdminMonitoring({ open }: { open: (page: number) => void }) {
  const [tab, setTab] = useState<"monitoring" | "activity" | "audit" | "signals" | "scores" | "fundamentals" | "fundamentalHistory" | "jobs" | "journal" | "exits" | "paperExits">("monitoring");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (tab !== "monitoring") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      setBusy(true);
      try {
        const res = await fetch("/api/admin/monitoring", {
          signal: controller.signal, cache: "no-store",
        });
        if (!res.ok) {
          setError(res.status === 403
            ? "Admin & Monitoring tersedia di terminal lokal."
            : "Status server belum bisa dibaca.");
          return;
        }
        const data: Snapshot = await res.json();
        if (!controller.signal.aborted) {
          setSnapshot(data);
          setError("");
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof TypeError
            ? "Koneksi ke server lokal terputus."
            : "Status belum tersedia. Periksa koneksi ke terminal lokal.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setBusy(false);
          timer = setTimeout(load, 15_000);
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refresh, tab]);

  const data = snapshot;
  const archive = data?.archive;
  const schedule = data?.schedule;
  const job = schedule?.job;
  const yahoo = data?.yahoo;
  const lastYahoo = yahoo?.last;
  const errors = Object.entries(archive?.errors ?? {}).sort((a, b) => b[1] - a[1]);

  return <article className="admin-monitor">
    <div className="admin-header">
      <div>
        <h1>Admin &amp; Monitoring</h1>
        <p>Pantau server, data pasar, dan sinkronisasi Terminal SahamLens.</p>
      </div>
      <button type="button" disabled={busy && tab === "monitoring"} onClick={() => setRefresh(n => n + 1)}>
        <RefreshCw size={16} /> {busy && tab === "monitoring" ? "Memeriksa…" : "Segarkan"}
      </button>
    </div>
    <div className="tools admin-tabs" role="group" aria-label="Bagian admin">
      {([["monitoring","Status sistem"],["jobs","Riwayat Job"],["journal","Audit Jurnal Sinyal"],["activity","Aktivitas pengguna"],["audit","Audit data"],["signals","Validasi sinyal"],["exits","Validasi TP/SL"],["paperExits","Paper TP/SL 2027"],["scores","Kalibrasi skor"],["fundamentals","Audit fundamental"],["fundamentalHistory","Arsip fundamental"]] as const).map(([id,label]) =>
        <button key={id} type="button" className={tab === id ? "active" : ""} aria-pressed={tab === id}
          onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === "jobs" ? <AdminJobs refresh={refresh} />
      : tab === "journal" ? <AdminJournal refresh={refresh} />
      : tab === "exits" ? <AdminExitValidation refresh={refresh} />
      : tab === "paperExits" ? <AdminPaperExits refresh={refresh} />
      : tab === "fundamentalHistory" ? <AdminFundamentalHistory refresh={refresh} />
      : tab === "fundamentals" ? <AdminFundamentals refresh={refresh} />
      : tab === "signals" || tab === "scores" ? <AdminValidation tab={tab} refresh={refresh} />
      : tab !== "monitoring" ? <AdminInspection key={tab} tab={tab} refresh={refresh} /> : <>
    {error && <p className="admin-alert" role="alert">{error} {data && "Angka di bawah berasal dari pemeriksaan terakhir."}</p>}
    {data && <>
      <div className="admin-snapshot">
        <Activity size={15} /> {error ? "Snapshot terakhir" : "Diperiksa"} {wib(data.as_of)}
        <span>Pembaruan otomatis tiap 15 detik</span>
      </div>

      <div className="admin-status">
        <section>
          <Server size={21} />
          <h2>Server lokal</h2>
          <strong className={error ? "admin-warn" : "admin-ok"}>{error ? "Tidak terjangkau" : "Berjalan"}</strong>
          <p>Aktif selama {uptime(data.server.uptime)}</p>
          <small>Mulai {wib(data.server.started_at)}</small>
        </section>
        <section>
          <Database size={21} />
          <h2>Database SQLite</h2>
          <strong className={data.database.ok ? "admin-ok" : "admin-warn"}>
            {data.database.ok ? "Dapat dibaca" : "Pemeriksaan gagal"}
          </strong>
          {data.database.ok && <p>Pemeriksaan {data.database.ms} ms · {data.database.mode?.toUpperCase()}</p>}
          <small>Arsip pasar Terminal SahamLens</small>
        </section>
        <section>
          <Radio size={21} />
          <h2>Yahoo Finance</h2>
          <strong className={lastYahoo?.error ? "admin-warn" : lastYahoo ? "admin-ok" : ""}>
            {lastYahoo ? lastYahoo.error ?? "Respons diterima" : "Belum ada permintaan"}
          </strong>
          <p>{lastYahoo ? wib(lastYahoo.at) + " · " + lastYahoo.ms + " ms" : "Menunggu aktivitas pengambilan data."}</p>
          <small>{number(yahoo?.requests ?? 0)} permintaan · {number(yahoo?.errors ?? 0)} gagal sejak server mulai</small>
        </section>
        <section>
          <CalendarClock size={21} />
          <h2>Sinkronisasi harian</h2>
          <strong className={schedule?.active ? "admin-ok" : "admin-warn"}>
            {schedule?.running ? "Sedang berjalan" : schedule?.active ? "Terjadwal" : "Tidak aktif"}
          </strong>
          <p>Senin–Jumat mulai pukul {schedule?.hour}.00 WIB</p>
          <small>{schedule?.next_at && schedule.next_at <= data.as_of ? "Menunggu pemeriksaan berikutnya" : wib(schedule?.next_at)}</small>
        </section>
      </div>

      <div className="admin-detail">
        <section>
          <h2>Arsip dan cakupan data</h2>
          {archive ? <>
            <dl>
              <div><dt>Sesi IHSG terakhir</dt><dd>{archive.session ?? "Belum ada data"}</dd></div>
              <div><dt>Saham dalam arsip</dt><dd>{number(archive.stocks)}</dd></div>
              <div><dt>Saham selaras dengan sesi IHSG</dt><dd>{number(archive.aligned)}</dd></div>
              <div><dt>Candle harian saham</dt><dd>{number(archive.bars)}</dd></div>
            </dl>
            <h3>Catatan pemeriksaan per simbol</h3>
            {errors.length ? <dl>{errors.map(([reason, count]) =>
              <div key={reason}><dt>{reason}</dt><dd>{number(count)}</dd></div>)}</dl>
              : <p>{archive.last_checked ? "Tidak ada kegagalan tercatat." : "Belum ada pemeriksaan arsip."}</p>}
            <small>Catatan terakhir {wib(archive.last_checked)}</small>
          </> : <p>Arsip belum dapat diperiksa.</p>}
        </section>
        <section>
          <h2>Pekerjaan sinkronisasi</h2>
          <dl>
            <div><dt>Status pekerjaan terakhir</dt><dd>{job?.message || "Belum berjalan sejak server mulai"}</dd></div>
            <div><dt>Dimulai</dt><dd>{wib(job?.started_at)}</dd></div>
            <div><dt>Selesai</dt><dd>{wib(job?.finished_at)}</dd></div>
            <div><dt>Pemicu</dt><dd>{job?.source ?? "—"}</dd></div>
            <div><dt>Simbol diproses</dt><dd>{job?.total ? number(job.done) + " / " + number(job.total) : "—"}</dd></div>
            <div><dt>Simbol gagal pada pekerjaan ini</dt><dd>{job?.failures === undefined ? "—" : number(job.failures)}</dd></div>
          </dl>
          {!!job?.total && <progress aria-label="Kemajuan sinkronisasi" value={job.done} max={job.total} />}
          <small>Pemeriksaan jadwal tiap {schedule?.interval} detik selama server aktif. Jadwal mengikuti hari kerja, termasuk hari libur bursa yang jatuh pada hari kerja.</small>
          <h3>Koneksi Yahoo</h3>
          <dl>
            <div><dt>Respons berhasil terakhir</dt><dd>{wib(yahoo?.last_success)}</dd></div>
            <div><dt>Gangguan terakhir</dt><dd>{yahoo?.last_error ? yahoo.last_error.error + " · " + wib(yahoo.last_error.at) : "—"}</dd></div>
          </dl>
        </section>
      </div>
    </>}
    </>}
    <div className="admin-links" aria-label="Menu terkait">
      {[
        { page: 14, title: "Radar Harian", description: "Tinjau kandidat penutupan sebelum menyusun rencana.", Icon: Radio },
        { page: 1, title: "Scanner dan sinkronisasi", description: "Kelola arsip dan periksa data saham.", Icon: ChartNoAxesCombined },
        { page: 11, title: "Evaluasi strategi", description: "Lihat pengujian formula dan hasil setelah biaya.", Icon: FlaskConical },
        { page: 12, title: "Demo Trade", description: "Buka portofolio virtual dan validasi strategi 2027.", Icon: Wallet },
      ].map(({ page, title, description, Icon }) => <button key={page} type="button" onClick={() => open(page)}>
        <Icon size={20} /><span><b>{title}</b><small>{description}</small></span><ArrowUpRight size={16} />
      </button>)}
    </div>
  </article>;
}
