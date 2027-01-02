import { useEffect, useState } from "react";
import { CAPITAL, type advancePaperExit } from "./paperExit";
import { ATR_LIMIT, filterLabel } from "./entryFilter";
import { day } from "./rating";
import { tradeCosts } from "./walk";

export type PaperExitReport = ReturnType<typeof advancePaperExit> | null;
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 })
  .format;
const pct = (n: number) => number(n) + "%";
const rupiah = (value: number) => "Rp" + number(Math.round(value));

export function PaperExitComparison({ report }: { report: PaperExitReport }) {
  const state = report?.state;
  const pending = state?.pending;
  const compared = state?.closed.length ?? 0;
  const filter = state?.trailingFilter;
  return (
    <section className="admin-inspection">
      <h2>Paper trading 2027 · Trailing 1 ATR vs tutup H+5</h2>
      <p>
        Kedua portofolio mulai dengan {rupiah(CAPITAL)}, memakai Rencana Sesi
        yang tercatat sebelum harga buka, dan membeli saham dengan jumlah lot
        yang sama. Satu kelompok posisi berjalan selama lima sesi bursa. Modal
        untuk posisi berikutnya memakai saldo yang lebih kecil agar jumlah lot
        tetap sama.
      </p>
      <p>
        Fee beli {pct(tradeCosts.buyFee * 100)}, fee jual{" "}
        {pct(tradeCosts.sellFee * 100)} dan slippage{" "}
        {pct(tradeCosts.slippage * 100)} per sisi untuk rencana saat ini. Nilai
        portofolio memakai harga tutup harian setelah biaya jual. Pengisian
        order disimulasikan dari candle harian Yahoo.
      </p>
      <p>
        Portofolio pembanding trailing memakai batas ATR {ATR_LIMIT}% dari harga
        tutup sinyal dan filter aksi korporasi. Slot yang tersaring tetap di
        kas.
      </p>
      {report?.blocked && (
        <p className="admin-alert" role="status">
          Pembaruan tertahan di {day(report.blocked.date)} ·{" "}
          {report.blocked.code} · {report.blocked.reason}. Kedua portofolio
          ditampilkan hingga sesi terakhir yang lengkap.
        </p>
      )}
      {state?.last ? (
        <p>
          {number(state.curve.length)} sesi diproses hingga {day(state.last)} ·{" "}
          {number(state.started)} posisi sempat dibuka
          {" · "}
          {number(compared)} posisi selesai di kedua metode ·{" "}
          {number(state.cashSessions)} sesi tanpa posisi ·{" "}
          {number(state.skipped)} kandidat dilewati
        </p>
      ) : (
        !report?.blocked && (
          <p role="status">
            Menunggu candle penutupan pertama tahun 2027 dari Yahoo.
          </p>
        )
      )}
      {state?.started ? (
        <>
          <div
            className="admin-table"
            tabIndex={0}
            role="region"
            aria-label="Perbandingan paper trading 2027"
          >
            <table>
              <thead>
                <tr>
                  {[
                    "Cara keluar",
                    "Nilai portofolio",
                    "Hasil neto portofolio",
                    "Drawdown maksimum",
                    "Posisi ditutup",
                  ].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Trailing 1 ATR", state.trailing],
                    ["Tutup H+5", state.fixed],
                  ] as const
                ).map(([label, account]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{rupiah(account.equity)}</td>
                    <td>{pct(100 * (account.equity / CAPITAL - 1))}</td>
                    <td>{pct(account.drawdown)}</td>
                    <td>{number(account.exits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Drawdown maksimum adalah penurunan terdalam dari puncak nilai
            portofolio berdasarkan harga tutup, termasuk saat posisi masih
            berjalan.
          </small>
        </>
      ) : (
        <p>Hasil neto dan drawdown tersedia setelah transaksi pertama.</p>
      )}
      {filter && state && filter.offered > 0 && (
        <section>
          <h3>Trailing 1 ATR · Dengan dan tanpa filter</h3>
          <p>
            Perbandingan sejak {day(filter.since)} ·{" "}
            {number(filter.rejected.length)} dari {number(filter.offered)}{" "}
            kandidat tersaring.
          </p>
          <div
            className="admin-table"
            tabIndex={0}
            role="region"
            aria-label="Paper trading dengan dan tanpa filter"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Filter</th>
                  <th scope="col">Nilai portofolio</th>
                  <th scope="col">Hasil neto</th>
                  <th scope="col">Drawdown maksimum</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Tanpa filter risiko</td>
                  <td>{rupiah(state.trailing.equity)}</td>
                  <td>
                    {pct(100 * (state.trailing.equity / filter.initial - 1))}
                  </td>
                  <td>{pct(filter.baselineDrawdown)}</td>
                </tr>
                <tr>
                  <td>Aksi korporasi + batas ATR</td>
                  <td>{rupiah(filter.account.equity)}</td>
                  <td>
                    {pct(100 * (filter.account.equity / filter.initial - 1))}
                  </td>
                  <td>{pct(filter.account.drawdown)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {!!filter.rejected.length && (
            <details>
              <summary>Kandidat terbaru yang tersaring</summary>
              <ul>
                {filter.rejected
                  .slice(-25)
                  .reverse()
                  .map((row) => (
                    <li key={row.signal + row.code}>
                      {day(row.signal)} · {row.code} · {filterLabel(row)} · ATR{" "}
                      {pct(row.atrPct)}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {pending && (
        <details>
          <summary>Posisi berjalan · H+{pending.age} dari 5</summary>
          <ul>
            {pending.positions.map((p) => (
              <li key={p.code}>
                {p.code} · {number(p.lots)} lot @ {rupiah(p.entry)} ·{" "}
                {p.trailing
                  ? "Trailing keluar di " + rupiah(p.trailing.price)
                  : "Stop sesi berikutnya " + rupiah(p.stop)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!!compared && (
        <details>
          <summary>Rincian posisi selesai</summary>
          <div
            className="admin-table"
            tabIndex={0}
            role="region"
            aria-label="Posisi selesai paper trading"
          >
            <table>
              <thead>
                <tr>
                  {[
                    "Masuk",
                    "Saham",
                    "Lot",
                    "Harga masuk",
                    "Trailing",
                    "Neto trailing",
                    "Tutup H+5",
                    "Neto H+5",
                  ].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state!.closed
                  .slice(-25)
                  .reverse()
                  .map((p) => (
                    <tr key={p.signal + p.code}>
                      <td>{day(p.entryDate)}</td>
                      <td>{p.code}</td>
                      <td>{number(p.lots)}</td>
                      <td>{rupiah(p.entry)}</td>
                      <td>
                        {day(p.trailing.date)} · {rupiah(p.trailing.price)} ·{" "}
                        {p.trailing.reason === "stop" ? "Stop" : "H+5"}
                      </td>
                      <td>{pct(p.trailing.net)}</td>
                      <td>
                        {day(p.h5.date)} · {rupiah(p.h5.price)}
                      </td>
                      <td>{pct(p.h5.net)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

export function AdminPaperExits({ refresh }: { refresh: number }) {
  const [report, setReport] = useState<PaperExitReport>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    fetch("/api/admin/paper-exits", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Paper trading belum bisa dibaca.");
        const data: PaperExitReport = await response.json();
        if (!controller.signal.aborted) setReport(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [refresh]);
  if (error)
    return (
      <p className="admin-alert" role="alert">
        Paper trading belum bisa dibaca.
      </p>
    );
  return report === undefined ? (
    <p role="status">Membaca hasil paper trading…</p>
  ) : (
    <PaperExitComparison report={report} />
  );
}
