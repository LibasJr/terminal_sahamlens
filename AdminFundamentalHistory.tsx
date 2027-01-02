import { useEffect, useState } from "react";
import type { Version } from "./fundamentalHistory";

type Archive = { rows: Version[]; columns: string[] };
const endpoint = "/api/admin/fundamental-history";
const number = new Intl.NumberFormat("id-ID").format;

export function AdminFundamentalHistory({ refresh }: { refresh: number }) {
  const [archive, save] = useState<Archive | null>(null);
  const [error, setError] = useState("");
  const [message, note] = useState("");
  const [upload, setUpload] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const [code, setCode] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw Error("Arsip belum bisa dibaca.");
        save(await res.json());
      })
      .catch(cause => { if (!controller.signal.aborted) setError(String(cause.message)); });
    return () => controller.abort();
  }, [refresh, revision]);

  const rows = archive?.rows.filter(row => row.code.includes(code.toUpperCase().trim())) ?? [];
  const current = Math.min(page,Math.max(0,Math.ceil(rows.length/25)-1));
  return <section className="admin-inspection">
    <h2>Arsip fundamental</h2>
    <p>Versi laporan tahunan beserta tanggal publikasi. Angka pembanding dan penyajian kembali mulai tersedia pada tanggal publikasi dokumen yang memuatnya.</p>
    {archive && <dl className="admin-counts">
      <div><dt>Emiten</dt><dd>{number(new Set(archive.rows.map(row => row.code)).size)}</dd></div>
      <div><dt>Versi data</dt><dd>{number(archive.rows.length)}</dd></div>
    </dl>}
    <form className="tools" onSubmit={async e => {
      e.preventDefault();
      if (!upload || busy) return;
      setBusy(true); setError(""); note("");
      try {
        const res = await fetch(endpoint, {method:"POST", body:upload, headers:{"X-SahamLens":"import"}});
        if (res.status === 403) throw Error("Masuk melalui Demo Trade untuk mengimpor dari terminal lokal.");
        const data = await res.json();
        if (!res.ok) throw Error(data.detail || "Impor gagal.");
        note(number(data.added) + " versi ditambahkan · " + number(data.duplicates) + " sudah ada.");
        reload(n => n+1);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Impor gagal."); }
      finally { setBusy(false); }
    }}>
      <label>Berkas laporan CSV <input type="file" accept=".csv,text/csv" onChange={e => setUpload(e.target.files?.[0] ?? null)} /></label>
      <button type="submit" disabled={busy || !upload}>{busy ? "Mengimpor…" : "Impor versi laporan"}</button>
      {archive && <a download="template-fundamental.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(archive.columns.join(",")+"\r\n")}>Unduh template</a>}
    </form>
    <small>Gunakan nominal dalam unit penuh, tanggal YYYY-MM-DD, serta tautan laporan dan bukti publikasi. Impor memerlukan sesi masuk lokal.</small>
    {error && <p className="admin-alert" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {archive && <>
      <div className="tools"><label>Kode <input value={code} onChange={e => { setCode(e.target.value); setPage(0); }} placeholder="Cari kode" /></label></div>
      {rows.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Versi laporan fundamental">
        <table><thead><tr>{["Kode","Akhir tahun buku","Dipublikasikan","Mata uang","Laba induk","Ekuitas induk","Sumber"].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.slice(current*25,(current+1)*25).map(row => <tr key={row.code+row.period_end+row.published}>
            <td>{row.code}</td><td>{row.period_end}</td><td>{row.published}</td><td>{row.currency}</td>
            <td>{number(row.net_income)}</td><td>{number(row.equity)}</td>
            <td><a href={row.source_url} target="_blank" rel="noreferrer">Laporan</a> · <a href={row.publication_url} target="_blank" rel="noreferrer">Publikasi</a></td>
          </tr>)}</tbody>
        </table>
      </div> : <p>{archive.rows.length ? "Kode tidak ditemukan di arsip." : "Belum ada laporan bertanggal publikasi."}</p>}
      {rows.length > 25 && <div className="tools">
        <button disabled={!current} onClick={() => setPage(current-1)}>Sebelumnya</button>
        <span>{current*25+1}–{Math.min((current+1)*25,rows.length)} dari {number(rows.length)}</span>
        <button disabled={(current+1)*25>=rows.length} onClick={() => setPage(current+1)}>Berikutnya</button>
      </div>}
    </>}
  </section>;
}
