import LimitPanel from "./LimitPanel";
import ValidationPanel from "./ValidationPanel";
import { useEffect, useState } from "react";
import type { archive } from "./archive";
import { evaluateRows, exportEvaluation, type Phase } from "./evaluation";

type Data = ReturnType<typeof archive>;
const pc = (v: number | null) => (v === null ? "—" : v.toFixed(3) + "%");
const fmt = (v: number) =>
  v.toLocaleString("id-ID", { maximumFractionDigits: 2 });
export function Evaluation() {
  const [walk,setWalk]=useState(true);
  const [limit,lab]=useState(true)
  const [options,configure]=useState({capital:10000000,risk:.5})
  const [report, set] = useState<Data | null>(null),
    [message, note] = useState("Memproses arsip SQLite…"),
    [revision, reload] = useState(0);
  const [period, choose] = useState<Phase>("Uji 2026"),
    [order, sort] = useState("Neto"),
    [rule, filter] = useState("Mean reversion + filter");
  useEffect(() => {
    const w = new Worker(new URL("./archive.worker.ts", import.meta.url), {
      type: "module",
    });
    w.onmessage = ({ data }) => {
      set(data.report ?? null);
      note(data.error || "");
      w.terminate();
    };
    w.onerror = () => {
      note("Perhitungan gagal. Periksa arsip Scanner.");
      w.terminate();
    };
    w.postMessage(options);
    return () => w.terminate();
  }, [revision,options]);
  function refresh() {
    set(null);
    note("Memproses arsip SQLite…");
    reload(revision + 1);
  }
  if (!report)
    return (
      <section>
        <h1>Evaluasi strategi</h1>
        <p>{message}</p>
        <button onClick={refresh}>Hitung ulang</button>
      </section>
    );
  const { next, evaluation } = report;
  const all = evaluateRows(evaluation, period);
  const valid = all.filter((x) => x.count);
  const best = valid[0],
    hit = [...valid].sort((a, b) => b.accuracy! - a.accuracy!)[0];
  const rows =
    order === "Neto"
      ? all
      : [...all].sort(
          (a, b) =>
            (order === "Akurasi" ? (b.accuracy ?? -1) : (b.fee ?? -999)) -
            (order === "Akurasi" ? (a.accuracy ?? -1) : (a.fee ?? -999)),
        );
  const picks = next.lists.find((x) => x.rule === rule)!.picks;
  const raw = next.lists.find(
    (x) => x.rule === rule.replace(" + filter", ""),
  )!.picks;
  const paused = next.base.regime === "Bearish" && rule.endsWith("filter");
  const visible = paused ? raw : picks;

  const stale =
    Date.now() / 1000 + 25200 - Date.parse(next.base.date) / 1000 > 7 * 86400;
  const good = valid.filter((x) => x.expectancy! > 0);
  function download() {
    const href = URL.createObjectURL(
      new Blob([exportEvaluation(evaluation)], { type: "text/csv" }),
    );
    const a = document.createElement("a");
    a.href = href;
    a.download = "Evaluasi-" + report!.last + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  }
  return (
    <article className="audit15">
      <div className="headline">
        <h1>Evaluasi strategi</h1>
        <div className="tools">
          <button className={limit?"active":""} onClick={()=>lab(true)}>Limit & Risiko</button>
          <button className={!limit&&walk?"active":""} onClick={()=>{lab(false);setWalk(true)}}>Walk-forward</button>
          <button className={!limit&&!walk?"active":""} onClick={()=>{lab(false);setWalk(false)}}>Aturan v0.15</button>
          {!limit&&!walk&&<><select
            aria-label="Periode evaluasi"
            value={period}
            onChange={(e) => choose(e.target.value as Phase)}
          >
            {["Awal", "Uji 2026", "Baru"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button onClick={download}>Ekspor CSV</button></>}
          <button onClick={refresh}>Hitung ulang</button>
        </div>
      </div>
      <div className="asof">
        {report.first} — {report.last} · {report.sessions} sesi IHSG ·{" "}
        {report.count}/{report.master} saham · {report.research.audited} seri
        diperiksa terhadap Yahoo
      </div>
      {limit?<LimitPanel data={report.limit} apply={o=>{configure(o);refresh()}}/>:walk?<ValidationPanel data={report.validation}/>:<>
      {best ? (
        <div className="stats">
          <section>
            Positif setelah slippage
            <h1>
              {good.length} / {valid.length}
            </h1>
            {all.length - valid.length} tanpa grup lengkap
          </section>
          <section>
            Rerata neto tertinggi
            <h1 className={best.expectancy! <= 0 ? "down" : "up"}>
              {pc(best.expectancy)}
            </h1>
            {best.rule} · {best.exit}
          </section>
          <section>
            Menang per posisi<h1>{fmt(hit.accuracy!)}%</h1>
            {valid.filter((x) => x.accuracy === hit.accuracy).length} kombinasi
            di nilai tertinggi
          </section>
          <section>
            IHSG · {next.base.date}
            <h1>{next.base.regime}</h1>
            {next.eligible} saham likuid lolos
          </section>
        </div>
      ) : (
        <p>Belum ada grup lengkap pada periode ini.</p>
      )}
      <div className="grid">
        <section>
          <h2>Hasil per aturan dan durasi</h2>
          <div className="tools">
            {["Neto", "Akurasi", "Fee saja"].map((k) => (
              <button
                className={order === k ? "active" : ""}
                key={k}
                onClick={() => sort(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="ranklist">
            <table>
              <thead>
                <tr>
                  {[
                    "Aturan",
                    "Keluar",
                    "Grup",
                    "Win fee",
                    "Win neto",
                    "Fee saja",
                    "Neto",
                    "PF",
                    "DD maks.",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr
                    key={x.rule + x.exit}
                    onClick={() => filter(x.rule)}
                    className={rule === x.rule ? "active" : ""}
                  >
                    <td>{x.rule}</td>
                    <td>{x.exit}</td>
                    <td>{x.count}</td>
                    <td>
                      {x.accuracyFee === null ? "—" : fmt(x.accuracyFee) + "%"}
                    </td>
                    <td>{x.accuracy === null ? "—" : fmt(x.accuracy) + "%"}</td>
                    <td>{pc(x.fee)}</td>
                    <td
                      className={
                        x.expectancy === null
                          ? ""
                          : x.expectancy > 0
                            ? "gain"
                            : "loss"
                      }
                    >
                      {pc(x.expectancy)}
                    </td>
                    <td>{x.factor?.toFixed(3) ?? "—"}</td>
                    <td>{x.drawdown === null ? "—" : fmt(x.drawdown) + "%"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Menang = posisi neto positif. Fee beli 0,15% dan jual 0,25%. Neto
            menambah slippage 0,1% per sisi. PF dan drawdown dihitung dari hasil
            grup.
          </p>
        </section>
        <section>
          <h2>Pantauan sesi berikutnya</h2>
          <select
            value={rule}
            onChange={(e) => filter(e.target.value)}
            aria-label="Aturan pantauan"
          >
            {next.lists.map((x) => (
              <option key={x.rule}>{x.rule}</option>
            ))}
          </select>
          <p className="notice">
            {stale
              ? "Arsip lebih dari 7 hari. Perbarui melalui Scanner."
              : paused
                ? "Kas · IHSG bearish. Filter menolak semua saham. Daftar di bawah hanya pembanding tanpa filter."
                : picks.length < 5
                  ? "Kas · kurang dari 5 kandidat."
                  : "Lima kandidat historis untuk ditinjau. Bukan instruksi transaksi."}
          </p>
          {!stale && (
            <table>
              <thead>
                <tr>
                  {["Kode", "Tutup", "Skor", "Jarak ATR", "RVOL"].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((x) => (
                  <tr key={x.code}>
                    <td>
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={
                          "https://stockbit.com/symbol/" + x.code.toLowerCase()
                        }
                      >
                        {x.code}
                      </a>
                    </td>
                    <td>{fmt(x.price)}</td>
                    <td>{x.tech}</td>
                    <td>{fmt(x.z)}</td>
                    <td>{fmt(x.ratio)}×</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>
            Urutan teknikal, lalu kekuatan relatif lima sesi terhadap IHSG.
            Jarak ATR diukur dari EMA21. Filter menghindari pasar bearish dan
            jarak di atas 1,5 ATR.
          </p>
          {best && (
            <>
              <h2>Ketahanan hasil terbaik</h2>
              <p>
                {best.rule} · {best.exit} · {best.positions} posisi
              </p>
              <p>
                Tanpa grup beraksi korporasi: {pc(best.clean)} ({best.checked}{" "}
                grup). Periode awal: {pc(best.early)}.
              </p>
              <p>
                {best.expectancy! <= 0
                  ? "Tidak ada rerata neto positif."
                  : "Hasil historis positif perlu diuji pada data baru."}{" "}
                Data 2026 sudah digunakan untuk perbandingan.
              </p>
            </>
          )}
        </section>
      </div>
      <details className="archive">
        <summary>Metode dan batasan</summary>Grup 5 saham dipilih tiap 5 sesi.
        Beli simulasi saat buka H+1, keluar saat tutup H+1, H+3, H+5 atau
        memakai stop dan target ATR selama maksimal 5 sesi. Jika stop dan target
        tersentuh bersamaan, stop didahulukan. Semua durasi memakai grup H+5
        yang sama dan lengkap. Grup tidak lengkap tidak dihitung. Hari aktif
        antar aturan berbeda. Tidak memasukkan dividen, meterai, biaya data,
        fraksi dan pembulatan lot. Daftar emiten dan papan saat ini dapat
        membiaskan hasil historis.
      </details>
    </>} </article>
  );
}
