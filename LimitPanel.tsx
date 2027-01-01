import { useState } from "react";
import type { limitLab } from "./limit";
import { download } from "./ValidationPanel";
const pc = (v: number | null) => (v === null ? "—" : v.toFixed(2) + "%");
const pct = (v: number | null) => (
  <span className={v === null ? "" : v > 0 ? "up" : "down"}>{pc(v)}</span>
);
export default function LimitPanel({
  data: d,
  apply,
}: {
  data: ReturnType<typeof limitLab>;
  apply: (o: { capital: number; risk: number }) => void;
}) {
  const [fixed, show] = useState(true);
  const [capital, set] = useState(String(d.capital));
  const [risk, change] = useState(String(d.risk));
  const strong = d.fixed.filter(
    (x) =>
      x.count >= 8 &&
      !x.missing &&
      x.dd >= -15 &&
      x.total! > 0 &&
      x.year! > 0 &&
      x.withoutBest! > 0 &&
      (x.factor ?? 0) > 1.3,
  );
  const best = strong[0];
  const w = d.walk;
  if (!d.start)
    return (
      <p>Perlu lebih dari 24 periode lengkap. Sinkronkan arsip Scanner.</p>
    );
  return (
    <div className="wf16 limit17">
      <form
        className="tools"
        onSubmit={(e) => {
          e.preventDefault();
          apply({ capital: +capital, risk: +risk });
        }}
      >
        <label>
          Modal simulasi (Rp)
          <input
            required
            type="number"
            min={100000}
            max={1e12}
            value={capital}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          Risiko per posisi (%)
          <input
            required
            type="number"
            min=".05"
            max="5"
            step=".05"
            value={risk}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <button type="submit">Uji ulang</button>
        <span>
          {d.start} — {d.end} · Rp {d.capital.toLocaleString("id-ID")} · risiko{" "}
          {d.risk}%
        </span>
      </form>
      <div className="stats">
        <section>
          Walk-forward neto<h1>{pct(w.total)}</h1>
          {d.folds.length} putaran · PF grup {w.factor?.toFixed(2) ?? "—"}
        </section>
        <section>
          Drawdown harian · adaptif<h1>{w.count ? pc(w.dd) : "—"}</h1>
          {w.stops} stop · {w.gaps} gap · {w.missing} grup hilang
        </section>
        <section>
          Order terisi · adaptif
          <h1>
            {w.fills} / {w.orders}
          </h1>
          {w.wins} transaksi untung
        </section>
        <section>
          Lolos uji sensitivitas
          <h1>
            {strong.length} / {d.fixed.length}
          </h1>
          Strategi tetap · retrospektif
        </section>
      </div>
      <div className="grid">
        <section>
          <div className="tools">
            <button
              className={fixed ? "active" : ""}
              onClick={() => show(true)}
            >
              Strategi tetap
            </button>
            <button
              className={!fixed ? "active" : ""}
              onClick={() => show(false)}
            >
              Putaran adaptif
            </button>
            <button
              onClick={() =>
                fixed
                  ? download(d.fixed, "Limit-v017")
                  : download(d.folds, "Adaptif-v017")
              }
            >
              Ekspor CSV
            </button>
          </div>
          <p>
            Limit dan stop dalam ATR. DD dihitung dari ekuitas penutupan harian.
            PF dihitung per grup.
          </p>
          <div className="ranklist" style={{ overflow: "auto" }}>
            <table>
              <thead>
                <tr>
                  {[
                    fixed ? "Strategi" : "Mulai · strategi",
                    "Limit",
                    "Stop",
                    "Isi / order",
                    "Neto",
                    "DD",
                    "PF",
                    "Hilang",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(fixed ? d.fixed : d.folds).map((x, i) => (
                  <tr
                    key={i}
                    className={
                      fixed && strong.some((y) => y === x) ? "pass17" : ""
                    }
                  >
                    <td>
                      {"date" in x ? x.date + " · " : ""}
                      {x.rule}
                    </td>
                    <td>{x.dip ?? "—"}</td>
                    <td>{x.width ?? "—"}</td>
                    <td>
                      {x.fills}/{x.orders}
                    </td>
                    <td>{pct(x.total)}</td>
                    <td>{x.count ? pc(x.dd) : "—"}</td>
                    <td>{x.factor?.toFixed(2) ?? "—"}</td>
                    <td>{x.missing}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Kandidat tetap · uji sensitivitas</h2>
          {best ? (
            <>
              <h1>{best.rule}</h1>
              <p>
                Limit −{best.dip} ATR · trailing stop {best.width} ATR
              </p>
              <p>
                Neto {pct(best.total)} · DD {pc(best.dd)} · PF{" "}
                {best.factor?.toFixed(2)}
              </p>
              <p>
                {best.wins} dari {best.fills} posisi untung · {best.count} grup
                aktif
              </p>
              <p>
                Tanpa grup terbaik {pct(best.withoutBest)} · 2026{" "}
                {pct(best.year)}
              </p>
            </>
          ) : (
            <p>Tidak ada yang lolos.</p>
          )}
          <p>
            Baris hijau memiliki minimal 8 grup, tanpa data hilang, DD ≤15%, PF
            &gt;1,3 serta hasil positif secara total, pada 2026, dan tanpa grup
            terbaik.
          </p>
          <p className="notice">
            Kandidat dipilih setelah melihat seluruh hasil. Gunakan hasil
            adaptif untuk menilai pemilihan sebelum periode uji.
          </p>
        </section>
      </div>
      <details className="archive">
        <summary>Aturan simulasi dan biaya</summary>
        Lima saham per grup. Limit H+1 dihitung dari penutupan sebelumnya,
        dibulatkan ke bawah. Low harus menembus limit. Jika buka lebih rendah,
        gunakan harga buka. Tidak terisi berarti kas. Satu lot 100 saham,
        maksimal 20% modal per posisi. Fee 0,15% beli dan 0,25% jual, ditambah
        beban slippage 0,1% per sisi. Stop awal dari harga terisi. Setelah
        tutup, stop hanya naik mengikuti harga tutup dikurangi kelipatan ATR 14,
        berlaku mulai sesi berikutnya. Gap melewati stop memakai harga buka.
        Keluar paling lambat H+5. Risiko aktual bisa melampaui anggaran. Grup
        dengan data tidak lengkap dikeluarkan. Antrean, dividen, dan meterai
        belum disimulasikan. Tiap empat periode, pemilih adaptif menilai 24
        periode lalu dengan skor return majemuk dibagi (5 + besar DD harian).
        Minimal 8 grup aktif, return positif, tanpa data hilang, DD maksimal
        15%. Jika tidak ada yang lolos, tetap kas.
      </details>
    </div>
  );
}
