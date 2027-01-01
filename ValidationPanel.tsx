import type { validate } from "./validation";
import { useState } from "react";
type Data = ReturnType<typeof validate>;
const pc = (x: number | null) => (x === null ? "—" : x.toFixed(2) + "%");
function result(x: number | null) {
  return (
    <span className={x === null ? "" : x > 0 ? "up" : "down"}>{pc(x)}</span>
  );
}
export function download(rows: object[], name: string) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const text = [
    keys.join(","),
    ...rows.map((r) =>
      Object.values(r)
        .map((v) =>
          typeof v === "number" ? v.toFixed(6).replace(/\.0+$/, "") : (v ?? ""),
        )
        .join(","),
    ),
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export default function ValidationPanel({ data: d }: { data: Data }) {
  const [fixed, show] = useState(false);
  if (!d.ledger.length)
    return (
      <p>Riwayat belum cukup untuk 24 periode latihan dan satu periode uji.</p>
    );
  const best = d.fixed.find((x) => x.count >= 8);
  const tested = d.fixed.filter((x) => x.count);
  return (
    <div className="wf16">
      <div className="stats">
        <section>
          Return majemuk neto<h1>{result(d.total)}</h1>
          {d.folds.length} putaran walk-forward
        </section>
        <section>
          Drawdown maksimum<h1>{result(d.drawdown)}</h1>Profit factor{" "}
          {d.factor?.toFixed(2) ?? "—"}
        </section>
        <section>
          Grup untung<h1>{pc(d.win)}</h1>
          {d.count} aktif · {d.ledger.length - d.count - d.missing} kas ·{" "}
          {d.missing} data hilang
        </section>
        <section>
          Strategi tetap positif
          <h1>
            {tested.filter((x) => x.total! > 0).length} / {tested.length}
          </h1>
          {d.fixed.length - tested.length} tanpa grup lengkap
        </section>
      </div>
      <div className="grid">
        <section>
          <div className="tools">
            <button
              className={!fixed ? "active" : ""}
              onClick={() => show(false)}
            >
              Putaran uji
            </button>
            <button
              className={fixed ? "active" : ""}
              onClick={() => show(true)}
            >
              Strategi tetap
            </button>
            <button
              onClick={() =>
                fixed
                  ? download(d.fixed, "Strategi-v016")
                  : download(d.ledger, "Walk-forward-v016")
              }
            >
              Ekspor CSV
            </button>
          </div>
          <p>
            {d.ledger[0].date} — {d.ledger.at(-1)!.end} ·{" "}
            {fixed
              ? "Perbandingan retrospektif, diurutkan menurut return majemuk."
              : "Pilihan dikunci sebelum uji. Kolom latih dan uji memuat return majemuk."}
          </p>
          <div className="ranklist" style={{ overflow: "auto" }}>
            {fixed ? (
              <table>
                <thead>
                  <tr>
                    {[
                      "Aturan · keluar",
                      "Grup",
                      "Hilang",
                      "Neto",
                      "DD",
                      "Tanpa terbaik",
                      "2026",
                    ].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.fixed.map((x) => (
                    <tr key={x.label}>
                      <td>{x.label}</td>
                      <td>{x.count}</td>
                      <td>{x.missing}</td>
                      <td>{result(x.total)}</td>
                      <td>{pc(x.drawdown)}</td>
                      <td>{pc(x.withoutBest)}</td>
                      <td>{pc(x.year)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    {[
                      "Mulai uji",
                      "Pilihan saat latihan",
                      "Latih",
                      "Aktif",
                      "Hilang",
                      "Uji",
                    ].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.folds.map((x) => (
                    <tr key={x.start} title={x.from + " → " + x.end}>
                      <td>{x.start}</td>
                      <td>{x.label}</td>
                      <td>{pc(x.train)}</td>
                      <td>
                        {x.count}/{x.size}
                      </td>
                      <td>{x.missing}</td>
                      <td>{result(x.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
        <section>
          <h2>Walk-forward menurut IHSG</h2>
          <table>
            <thead>
              <tr>
                <th>Kondisi</th>
                <th>Grup</th>
                <th>Menang</th>
                <th>Neto</th>
              </tr>
            </thead>
            <tbody>
              {d.regimes.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td>{r.count}</td>
                  <td>{pc(r.win)}</td>
                  <td>{result(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {best && (
            <>
              <h2>Strategi tetap terbaik · ≥8 grup</h2>
              <p>{best.label}</p>
              <p>
                Majemuk {result(best.total)} · DD {pc(best.drawdown)} ·{" "}
                {best.missing} data hilang
              </p>
              <p>
                Tanpa satu grup terbaik {result(best.withoutBest)}. Tahun 2026
                saja {result(best.year)}.
              </p>
            </>
          )}
          <p className="notice">
            Hasil hanya mencakup grup lengkap. Periode dengan data hilang dapat
            mengubah hasil. Pemilihan strategi tetap memakai seluruh periode
            uji.
          </p>
        </section>
      </div>
      <section>
        <h2>Metode validasi</h2>
        <p>
          Tiap periode mencakup 5 sesi. Dari 24 periode terakhir, pilih strategi
          dengan setidaknya 8 grup aktif, data lengkap dan return majemuk
          positif tertinggi setelah dibagi (5 + besar drawdown dalam poin
          persen). Jika tidak ada, tetap kas. Uji hingga 4 periode sebelum
          memilih ulang.
        </p>
        <p>
          Setiap grup berisi lima saham berbobot sama. Masuk saat buka H+1. Fee
          beli 0,15%, jual 0,25% dan slippage 0,10% per sisi. Dividen, meterai
          dan pembulatan lot belum dihitung. Hasil historis ini masih
          eksploratif.
        </p>
      </section>
    </div>
  );
}
