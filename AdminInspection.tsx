import { useEffect, useState } from "react";

type Account = {
  name: string;
  kind: string;
  status: string;
  online: boolean;
  unavailable?: boolean;
  last_login: number | null;
  last_seen: number | null;
};
type Activity = { as_of: number; window: number; rows: Account[] };
type Issuer = {
  code: string;
  board: string | null;
  in_master: boolean;
  last: number | null;
  count: number;
  missing: number;
  invalid: number;
  scanner_data: boolean;
  aligned: boolean;
  verified: boolean;
  note: string | null;
};
type Audit = {
  master: { stamp: number; source: string; total: number };
  dates: number[];
  index_invalid: number;
  syncing: boolean;
  rows: Issuer[];
  paper: {
    status: string;
    last: string | null;
    sessions: number | null;
    strategies: { name: string; dip: number; width: number; equity: number; closed: number; drawdown: number }[];
  };
};

const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const date = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeZone: "UTC",
});
const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});
const session = (n: number | null | undefined) => n == null ? "—" : date.format(n * 1000);
const time = (n: number | null | undefined) => n == null ? "—" : wib.format(n * 1000) + " WIB";
const PAGE_SIZE = 25;
function Summary({ items }: { items: [string, number][] }) {
  return <dl className="admin-counts">
    {items.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{fmt(value)}</dd></div>)}
  </dl>;
}
function Pagination({ size, page, select }: { size: number; page: number; select: (page: number) => void }) {
  if (size <= PAGE_SIZE) return null;
  return <div className="tools admin-pagination">
    <button disabled={!page} onClick={() => select(page - 1)}>Sebelumnya</button>
    <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, size)} dari {fmt(size)}</span>
    <button disabled={(page + 1) * PAGE_SIZE >= size} onClick={() => select(page + 1)}>Berikutnya</button>
  </div>;
}
function ActivityPanel({ data }: { data: Activity }) {
  const { rows } = data;
  const [filter, setFilter] = useState("semua");
  const [page, select] = useState(0);
  const shown = filter === "aktif" ? rows.filter(row => row.online) : rows;
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1));
  return <section className="admin-inspection">
    <h2>Aktivitas pengguna</h2>
    <p>Diperbarui {time(data.as_of)}. Aktif sekarang berarti sesi masih berlaku dengan aktivitas tercatat dalam {data.window / 60} menit terakhir.</p>
    <Summary items={[
      ["Aktif sekarang", rows.filter(row => row.online).length],
      ["Terlihat 24 jam terakhir", rows.filter(row => (row.last_seen ?? 0) > data.as_of - 86400).length],
      ["Belum tercatat", rows.filter(row => row.last_seen == null).length],
      ["Total akun", rows.length],
    ]} />
    <div className="tools"><label>Tampilkan <select value={filter} onChange={e => { setFilter(e.target.value); select(0); }}>
      <option value="semua">Semua akun</option><option value="aktif">Aktif sekarang</option>
    </select></label></div>
    {shown.length ? <>
      <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel aktivitas pengguna">
        <table><thead><tr>{["Akun", "Jenis", "Status", "Login terakhir", "Terakhir terlihat"].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(row => <tr key={row.kind + row.name}>
            <td>{row.name}</td><td>{row.kind}</td>
            <td className={row.online ? "admin-ok" : ""}>{row.online ? "Aktif sekarang" : row.unavailable ? "Data akun tidak terbaca" :
              row.status === "pending" ? "Menunggu aktivasi" : row.status === "blocked" ? "Diblokir" : "Tidak aktif sekarang"}</td>
            <td>{time(row.last_login)}</td><td>{time(row.last_seen)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <Pagination size={shown.length} page={current} select={select} />
    </> : <p>{rows.length ? "Belum ada sesi aktif yang tercatat." : "Belum ada akun yang terdaftar di database terminal ini."}</p>}
    <small>Riwayat mulai tercatat sejak fitur ini berjalan. Aktivitas hanya dicatat saat terminal terbuka dan sesi masuk masih berlaku.</small>
  </section>;
}
function AuditPanel({ data }: { data: Audit }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("masalah");
  const [page, select] = useState(0);
  const { rows, dates, master, paper } = data;
  const expected = rows.filter(row => row.in_master);
  const absent = expected.filter(row => row.last == null);
  const gaps = expected.filter(row => row.missing > 0 || row.invalid > 0);
  const ready = expected.filter(row => row.scanner_data);
  const verified = expected.filter(row => row.verified);
  const shown = rows.filter(row => row.code.includes(search.toUpperCase().trim()) &&
    (filter === "semua" || (filter === "siap" ? row.scanner_data : !row.scanner_data || Boolean(row.note))));
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1));
  return <div className="admin-audit">
    <section className="admin-inspection">
      <h2>Audit kelengkapan data</h2>
      <p>{dates.length ? <>{dates.length} sesi IHSG hingga {session(dates[0])}</> : "Belum ada data sesi IHSG"} ·
        Master {master.source || "belum tersedia"} · {time(master.stamp || null)}</p>
      {data.syncing && <p className="admin-alert">Sinkronisasi berjalan. Hasil ini mencakup data yang sudah tersimpan.</p>}
      {!!data.index_invalid && <p className="admin-alert">{fmt(data.index_invalid)} candle IHSG invalid dalam rentang audit.</p>}
      <Summary items={[
        ["Emiten di master", master.total],
        ["Selaras dan aktif pada sesi terakhir", expected.filter(row => row.aligned).length],
        ["Data siap untuk scanner harian", ready.length],
        ["Riwayat belum tersedia", absent.length],
        ["Sesi kosong atau candle rusak", gaps.length],
        ["Cek aksi korporasi masih berlaku", verified.length],
      ]} />
      <p>Kesiapan data memerlukan 21 sesi selaras dan valid, volume positif di sesi terakhir, serta papan selain Pemantauan Khusus. Filter strategi dinilai di Evaluasi.</p>
      <div className="tools">
        <label>Kode <input value={search} placeholder="Cari kode" onChange={e => { setSearch(e.target.value); select(0); }} /></label>
        <label>Tampilkan <select value={filter} onChange={e => { setFilter(e.target.value); select(0); }}>
          <option value="masalah">Perlu diperiksa</option><option value="siap">Data siap</option><option value="semua">Semua simbol</option>
        </select></label>
      </div>
      {shown.length ? <>
        <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel audit data">
          <table><thead><tr>{["Kode", "Papan", "Sesi terakhir", "Candle", "Sesi kosong", "Invalid", "Aksi korporasi", "Catatan"].map(t => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(row => <tr key={row.code}>
              <td>{row.code}</td><td>{row.board || (row.in_master ? "Belum dicatat" : "Di luar master")}</td>
              <td>{session(row.last)}</td><td>{row.count}</td>
              <td>{row.last == null ? "—" : row.missing}</td><td>{row.invalid}</td>
              <td>{row.verified ? "Tercakup" : "Belum terverifikasi"}</td>
              <td>{row.note ?? (!row.in_master ? "Di luar master" : row.last == null ? "Belum ada riwayat" :
                row.board === "Pemantauan Khusus" ? "Dikecualikan dari scanner" :
                !row.aligned ? "Sesi terakhir belum valid atau volume nol" : row.scanner_data ? "Data siap" : "Riwayat terbaru belum lengkap")}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <Pagination size={shown.length} page={current} select={select} />
      </> : <p>Tidak ada simbol yang cocok dengan filter.</p>}
      <small>Sesi sebelum candle pertama emiten tidak dihitung sebagai sesi kosong. Catatan Yahoo berasal dari sinkronisasi terakhir per simbol.</small>
    </section>
    <section className="admin-inspection">
      <h2>Paper trading otomatis</h2>
      <p>{paper.status}{paper.last ? " · Sesi terakhir " + paper.last + " · " + paper.sessions + " sesi" : ""}</p>
      {paper.strategies.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel paper trading">
        <table><thead><tr>{["Strategi", "Limit / Stop", "Ekuitas", "Posisi ditutup", "Drawdown"].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{paper.strategies.map(row => <tr key={row.name + row.dip + "/" + row.width}>
            <td>{row.name}</td><td>{fmt(row.dip)} / {fmt(row.width)} ATR</td><td>Rp {fmt(row.equity)}</td><td>{row.closed}</td><td>{fmt(row.drawdown)}%</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Belum ada hasil strategi yang tersimpan.</p>}
    </section>
  </div>;
}

export function AdminInspection({ tab, refresh }: { tab: "activity" | "audit"; refresh: number }) {
  const [data, save] = useState<Activity | Audit | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const res = await fetch("/api/admin/" + tab, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw Error("Pemeriksaan tidak tersedia.");
        const result = await res.json();
        if (!controller.signal.aborted) {
          save(result);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) setError("Data admin belum bisa dibaca. Coba segarkan.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 30_000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [tab, refresh]);
  return <>
    {error && <p className="admin-alert" role="alert">{error} {data && "Snapshot sebelumnya ditampilkan."}</p>}
    {data ? ("as_of" in data ? <ActivityPanel data={data} /> : <AuditPanel data={data} />)
      : !error && <p role="status">Memeriksa data…</p>}
  </>;
}
