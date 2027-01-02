import { useEffect, useState } from "react";
import { fundamentalScore, type Annual } from "./rating";
import type { diagnostics } from "./diagnostics";

type Results = ReturnType<typeof diagnostics>;
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const pct = (value: number | null) => value == null ? "—" : number(value) + "%";

export function AdminValidation({ tab, refresh }: { tab: "signals" | "scores"; refresh: number }) {
  const [result, save] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [phase, setPhase] = useState("Uji 2026");
  const [horizon, setHorizon] = useState(5);
  const [view, setView] = useState("technical");
  useEffect(() => {
    setBusy(true);
    setError("");
    const worker = new Worker(new URL("./diagnostics.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({data}: MessageEvent<{result?: Results; error?: string}>) => {
      if (data.result) save(data.result);
      else setError(data.error ?? "Pemeriksaan belum tersedia.");
      setBusy(false);
      worker.terminate();
    };
    worker.onerror = () => { setError("Pemeriksaan arsip gagal dijalankan."); setBusy(false); worker.terminate(); };
    worker.postMessage(null);
    return () => worker.terminate();
  }, [refresh]);
  const signals = tab === "signals";
  const rows = result?.signals.filter(row => row.phase === phase && row.horizon === horizon) ?? [];
  const buckets = view === "combined" ? result?.combined : view === "matched" ? result?.matched : result?.calibration;
  const cells = buckets?.filter(row => row.phase === phase) ?? [];
  const coverage = result?.coverage.find(row => row.phase === phase);
  return <section className="admin-inspection">
    <h2>{signals ? "Validasi sinyal historis" : "Kalibrasi skor historis"}</h2>
    {busy && <p role="status">Menghitung dari arsip Yahoo lokal…</p>}
    {error && <p className="admin-alert" role="alert">{error}{result && " Hasil sebelumnya masih ditampilkan."}</p>}
    {result && <>
      <p>Arsip {result.first} hingga {result.last} · {number(result.stocks)} saham</p>
      <div className="tools">
        <label>Periode <select value={phase} onChange={e => setPhase(e.target.value)}>
          <option value="Awal">2025</option><option>Uji 2026</option><option value="Baru">2027 dan sesudahnya</option>
        </select></label>
        {!signals && <label>Skor <select value={view} onChange={e => setView(e.target.value)}>
          <option value="technical">Teknikal · semua sampel</option>
          <option value="combined">Gabungan · arsip bertanggal publikasi</option>
          <option value="matched">Teknikal · sampel gabungan yang sama</option>
        </select></label>}
        {signals && <label>Horizon <select value={horizon} onChange={e => setHorizon(+e.target.value)}>
          {[1,3,5].map(h => <option key={h} value={h}>H+{h}</option>)}
        </select></label>}
      </div>
      {signals && (rows.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel validasi sinyal">
        <table><thead><tr>{["Strategi","Grup lengkap","Posisi","Kas","Grup tidak lengkap","Posisi untung","Rerata neto"].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{rows.map(r => <tr key={r.rule}>
            <td>{r.rule}</td><td>{r.groups}</td><td>{r.count}</td><td>{r.cash}</td><td>{r.skipped}</td><td>{pct(r.win)}</td><td>{pct(r.net)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Belum ada periode uji lengkap pada arsip yang dipilih.</p>)}
      {!signals && view !== "technical" && coverage && <p>
        Cakupan {number(coverage.covered)} dari {number(coverage.eligible)} observasi layak · {number(coverage.symbols)} emiten.
        {coverage.covered === 0 && " Belum ada pasangan laporan yang memenuhi syarat pada periode ini."}
      </p>}
      {!signals && (cells.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel kalibrasi skor">
        <table><thead><tr>{["Skor saat sinyal","Observasi","Data hilang","Posisi untung H+5","Rerata neto H+5"].map(t => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{cells.map(r => <tr key={r.range}>
            <td>{r.range}</td><td>{number(r.count)}</td><td>{number(r.skipped)}</td><td>{pct(r.win)}</td><td>{pct(r.net)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Belum ada observasi kalibrasi pada periode yang dipilih.</p>)}
      <p>{signals
        ? "Lima saham per grup menurut aturan terminal. Masuk saat buka H+1 dan keluar saat tutup pada horizon pilihan. Kas berarti kandidat kurang dari lima atau filter pasar menahan posisi."
        : view === "technical"
          ? "Skor teknikal 0–100 dihitung pada tanggal sinyal. Tabel mencakup emiten yang lolos pemeriksaan teknikal dan likuiditas pada tanggal itu."
          : "Skor gabungan memakai 65% teknikal dan 35% fundamental. Laporan mulai dipakai setelah tanggal publikasinya. Bandingkan dengan Teknikal pada sampel gabungan yang sama. Cakupan mengikuti emiten yang dokumennya tersedia di arsip."}</p>
      <small>Observasi tiap lima sesi. Fee beli 0,15%, jual 0,25%, dan slippage 0,1% per sisi. Hasil retrospektif memakai master emiten saat ini.</small>
    </>}
  </section>;
}

type Report = {
  code: string; issuer: string; annual: (Annual & Record<string, unknown>)[];
  fields: string[]; source: string; automatic?:boolean; date: string | null; fetched_at: number;
};
const fieldNames: Record<string, string> = {
  NetIncome: "Laba bersih", StockholdersEquity: "Ekuitas", TotalRevenue: "Pendapatan",
  TotalAssets: "Total aset", BasicEPS: "Laba per saham",
  OperatingCashFlow: "Arus kas operasi", OrdinarySharesNumber: "Jumlah saham",
};

export function AdminFundamentals({ refresh }: { refresh: number }) {
  const [draft, setDraft] = useState("BBCA");
  const [code, setCode] = useState("");
  const [run, rerun] = useState(0);
  const [report, save] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    save(null); setError(""); setBusy(true);
    fetch("/api/admin/fundamentals/" + encodeURIComponent(code), { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw Error(data.detail ?? "Laporan tidak tersedia.");
        if (!controller.signal.aborted) save(data);
      })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [code, run, refresh]);
  let computed: ReturnType<typeof fundamentalScore> | undefined;
  let rejection = "";
  if (report?.date && report.annual.length) {
    try { computed = fundamentalScore(report.annual, report.date); }
    catch (cause) { rejection = cause instanceof Error ? cause.message : "Data belum memenuhi syarat."; }
  }
  return <section className="admin-inspection">
    <h2>Audit data fundamental</h2>
    <p>Tarik laporan tahunan Yahoo per emiten dan periksa kelayakannya untuk skor Terminal SahamLens.</p>
    <form className="tools" onSubmit={e => { e.preventDefault(); setCode(draft.trim().toUpperCase()); rerun(n => n + 1); }}>
      <label>Kode emiten <input value={draft} onChange={e => setDraft(e.target.value.toUpperCase())}
        maxLength={4} pattern="[A-Z]{4}" required /></label>
      <button disabled={busy}>{busy ? "Mengambil laporan…" : "Audit emiten"}</button>
    </form>
    {error && <p className="admin-alert" role="alert">{code} · {error}</p>}
    {report && <>
      <h3>{report.code} · {report.issuer}</h3>
      <p>{report.source}{report.automatic ? " · sinkron otomatis" : ""} · diambil {new Date(report.fetched_at * 1000).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
        {report.date && " · acuan sesi " + report.date}</p>
      {report.annual.length ? <>
        <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel kelengkapan fundamental">
          <table><thead><tr>{["Akhir periode","Mata uang",...report.fields.map(f => fieldNames[f] ?? f)].map(t => <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{report.annual.map(row => <tr key={row.end + row.currency}>
              <td>{row.end}</td><td>{row.currency}</td>
              {report.fields.map(field => <td key={field}>{typeof row[field] === "number" ? number(row[field] as number) : "—"}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {computed ? <div>
          <h3>Skor fundamental {computed.fund}/100 · periode {computed.y.end}</h3>
          <dl className="admin-counts">{computed.fundamental.map(([name, value, points, max]) =>
            <div key={name}><dt>{name}</dt><dd>{points}/{max}</dd><small>{value}</small></div>)}</dl>
        </div> : <p className="admin-alert">Skor belum tersedia. {rejection || "Belum ada sesi IHSG sebagai acuan."}</p>}
      </> : <p>Yahoo Finance belum menyediakan laporan tahunan untuk kode ini.</p>}
      <small>Angka mengikuti satuan dan mata uang laporan. Tanggal akhir periode berbeda dari tanggal laporan dipublikasikan. Tanda — berarti angka tidak tersedia.</small>
    </>}
  </section>;
}
