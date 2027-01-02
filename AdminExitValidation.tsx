import { useEffect, useState } from "react";
import { methods, type exitValidation } from "./exitValidation";
import { ATR_LIMIT, filterLabel } from "./entryFilter";
import { initialAtrStop } from "./limit";
import { day } from "./rating";
import { tradeCosts } from "./walk";

type Report = ReturnType<typeof exitValidation>;
type Source = Report["samples"][number]["source"];
const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const pct = (value: number | null) => value === null ? "—" : fmt(value) + "%";
const diff = (value: number | null) => value === null ? "—" : (value > 0 ? "+" : "") + fmt(value) + " pp";
const reasonLabels: Record<string, string> = { stop: "Stop loss", target: "Take profit", time: "Tutup sesi" };
const periods = [
  ["Awal", "2025"], ["Uji 2026", "Uji 2026"], ["Baru", "2027 dan sesudahnya"],
];

export function AdminExitValidation({ refresh }: { refresh: number }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [source, setSource] = useState<Source>("archive");
  const [phase, setPhase] = useState("Uji 2026");
  const [rule, setRule] = useState("Mean reversion + filter");
  const [method, setMethod] = useState(0);

  useEffect(() => {
    setBusy(true);
    setError("");
    const worker = new Worker(new URL("./exit-validation.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ report?: Report; error?: string }>) => {
      if (data.report) setReport(data.report);
      else setError(data.error ?? "Validasi belum tersedia.");
      setBusy(false);
      worker.terminate();
    };
    worker.onerror = () => {
      setError("Perhitungan validasi gagal dijalankan.");
      setBusy(false);
      worker.terminate();
    };
    worker.postMessage(null);
    return () => worker.terminate();
  }, [refresh]);

  const choices = report?.samples.filter(g => g.source === source && g.phase === phase) ?? [];
  const sample = choices.find(g => g.rule === rule) ?? choices[0];
  const worst = sample?.worst[5];

  return <section className="admin-inspection">
    <h2>Perbandingan cara keluar</h2>
    <p>Semua metode memakai saham, tanggal sinyal, dan harga masuk yang sama saat bursa buka H+1. H+ dihitung dalam sesi bursa.</p>
    {busy && <p role="status">Menghitung dari arsip harga lokal…</p>}
    {error && <p className="admin-alert" role="alert">{error}{report && " Hasil sebelumnya masih ditampilkan."}</p>}
    {report && <>
      <p>Arsip Yahoo {report.first} hingga {report.last} · {fmt(report.stocks)} saham</p>
      <div className="tools">
        <label>Sumber sinyal <select value={source} onChange={e => {
          const next = e.target.value as Source;
          setSource(next);
          const latest = report.samples.find(g => g.source === next);
          setPhase(next === "archive" ? "Uji 2026" : latest?.phase ?? "Baru");
        }}>
          <option value="archive">Uji historis</option><option value="journal">Jurnal Rencana Sesi</option>
        </select></label>
        <label>Periode <select value={phase} onChange={e => setPhase(e.target.value)}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Strategi <select disabled={!sample} value={sample?.rule ?? ""} onChange={e => setRule(e.target.value)}>
          {sample ? choices.map(g => <option key={g.rule}>{g.rule}</option>) : <option value="">Belum ada strategi</option>}
        </select></label>
      </div>
      <p>{source === "archive" ? "Uji historis mengambil sinyal setiap lima sesi dengan aturan Terminal SahamLens dan daftar emiten saat ini."
        : "Jurnal hanya menghitung posisi yang sudah selesai di H+1, H+3 dan H+5 serta cocok dengan harga yang tercatat."}</p>
      {sample && <p>
        {fmt(sample.count)} posisi diuji · {fmt(sample.cash)} periode tanpa posisi · {fmt(sample.skipped)} posisi dengan data kurang atau berubah
        {" · "}{fmt(sample.splits)} posisi dikeluarkan karena perubahan jumlah saham (split) · {fmt(sample.unaudited)} posisi tanpa audit cakupan Yahoo
      </p>}
      {sample?.count ? <>
        <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel validasi TP/SL">
          <table>
            <thead><tr>{["Cara keluar", "Posisi", "Posisi untung", "Rata-rata neto", "Selisih vs H+5", "Hasil terburuk", ...(source === "archive" ? ["Drawdown harian"] : []), "Stop loss", "Take profit", "Tutup sesi"].map(label =>
              <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{sample.metrics.map(row => <tr key={row.method}>
              <td>{row.method}</td><td>{fmt(row.count)}</td><td>{pct(row.win)}</td><td>{pct(row.mean)}</td>
              <td>{diff(row.versusH5)}</td><td>{pct(row.worst)}</td>{source === "archive" && <td>{pct(row.drawdown)}</td>}
              <td>{fmt(row.stop)}</td><td>{fmt(row.target)}</td><td>{fmt(row.time)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {source === "archive" && <small>Drawdown historis memakai nilai portofolio pada penutupan harian dengan bobot 20% per posisi. Slot tanpa data pembanding dihitung sebagai kas.</small>}
        {sample.filters && <section>
          <h3>Trailing 1 ATR · Dampak filter risiko</h3>
          <p>Batas ATR {ATR_LIMIT}% dari harga tutup saat sinyal. Filter aksi korporasi membaca split, ex-dividen dan HMETD dalam jendela ATR 14 sesi, serta aksi pada hari masuk jika jadwal sudah diumumkan. Arsip HMETD masih parsial.</p>
          <div className="admin-table" tabIndex={0} role="region" aria-label="Perbandingan filter trailing 1 ATR">
            <table>
              <thead><tr>{["Filter", "Posisi masuk", "Tersaring", "Rata-rata neto per posisi", "Neto portofolio", "Drawdown harian"].map(label =>
                <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{sample.filters.variants.map(row => <tr key={row.name}>
                <td>{row.name}</td><td>{fmt(row.taken)}</td><td>{fmt(row.skipped)}</td><td>{pct(row.mean)}</td>
                <td>{pct(row.net)}</td><td>{pct(row.drawdown)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <small>Posisi tersaring tetap di kas dengan bobot awal 20%. Seluruh variasi memakai kandidat, biaya dan aturan keluar yang sama.</small>
          {!!sample.filters.excluded.length && <details>
            <summary>Audit posisi yang tersaring</summary>
            <div className="admin-table" tabIndex={0} role="region" aria-label="Posisi yang tersaring">
              <table>
                <thead><tr>{["Tanggal sinyal", "Saham", "ATR / harga", "Alasan", "Tanggal aksi", "Neto tanpa filter"].map(label =>
                  <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{sample.filters.excluded.map(row => <tr key={row.date + row.code}>
                  <td>{row.date}</td><td>{row.code}</td><td>{pct(row.atrPct)}</td><td>{filterLabel(row)}</td>
                  <td>{row.action?.source ? <a href={row.action.source} target="_blank" rel="noreferrer">{day(row.action.date)}</a>
                    : row.action ? day(row.action.date) : "—"}</td>
                  <td>{pct(row.net)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>}
        </section>}
        {worst && <details>
          <summary>Telusuri hasil trailing terburuk · {worst.code} · {pct(worst.exits[5].net)}</summary>
          <p>Masuk {worst.entryDate} di Rp{fmt(worst.entry)} · keluar {new Date(worst.exits[5].time * 1000).toISOString().slice(0, 10)} di Rp{fmt(worst.exits[5].price)}
            {" · "}ATR saat sinyal Rp{fmt(worst.atr)} ({pct(100 * worst.atr / worst.entry)} dari harga masuk).</p>
          <p>Stop awal Rp{fmt(initialAtrStop(worst.entry, worst.atr))} · stop saat keluar Rp{fmt(worst.exits[5].stop ?? 0)}
            {" · "}harga terendah H+1 sampai H+5 Rp{fmt(worst.low)}.
            {worst.exits[5].reason === "time" && " Stop tidak tersentuh. Posisi keluar saat tutup H+5."}</p>
        </details>}
        <details>
          <summary>Rincian {sample.details.length} posisi terbaru</summary>
          <div className="tools">
            <label>Cara keluar <select value={method} onChange={e => setMethod(Number(e.target.value))}>
              {methods.map((label, i) => <option key={label} value={i}>{label}</option>)}
            </select></label>
          </div>
          <div className="admin-table" tabIndex={0} role="region" aria-label="Rincian posisi validasi">
            <table>
              <thead><tr>{["Tanggal sinyal", "Saham", "Tanggal masuk", "Harga masuk", "Tanggal keluar", "Harga keluar", "Alasan keluar", "Neto"].map(label =>
                <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{sample.details.map(row => {
                const exit = row.exits[method];
                return <tr key={row.date + row.code}>
                  <td>{row.date}</td><td>{row.code}</td><td>{row.entryDate}</td><td>Rp{fmt(row.entry)}</td>
                  <td>{new Date(exit.time * 1000).toISOString().slice(0, 10)}</td><td>Rp{fmt(exit.price)}</td>
                  <td>{reasonLabels[exit.reason]}</td><td title={`Beli ${pct(row.costs.buyFee * 100)} · jual ${pct(row.costs.sellFee * 100)} · slippage per sisi ${pct(row.costs.slippage * 100)}`}>{pct(exit.net)}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </details>
      </> : <p>Belum ada posisi dengan data lengkap sampai H+5 pada pilihan ini.</p>}
      <p>ATR 14 mengukur kisaran gerak harga. Stop loss dan take profit tetap memakai ATR saat sinyal. Trailing stop 1 ATR hanya bisa naik. Batas baru dihitung saat tutup dan berlaku mulai sesi berikutnya. Posisi yang masih terbuka ditutup di H+5.</p>
      <p>Jika bursa buka di bawah stop, simulasi memakai harga buka. Jika stop dan target sama-sama tersentuh setelah buka pada candle yang sama, simulasi mendahulukan stop.</p>
      <small>{source === "archive"
        ? `Hasil neto sudah memperhitungkan fee beli ${pct(tradeCosts.buyFee * 100)}, fee jual ${pct(tradeCosts.sellFee * 100)} dan slippage ${pct(tradeCosts.slippage * 100)} per sisi.`
        : "Hasil neto memakai fee dan slippage yang tersimpan pada tiap Rencana Sesi."} Dividen tidak masuk perhitungan.</small>
    </>}
  </section>;
}
