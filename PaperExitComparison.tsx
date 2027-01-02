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
  const corporate = state?.corporateComparison;
  const variants = [
    {
      label: "Tanpa filter risiko",
      account: state?.trailing,
      base: corporate?.baseline,
      skipped: 0,
    },
    {
      label: "Aksi korporasi saja",
      account: corporate?.account,
      base: corporate
        ? {
            initial: corporate.baseline.initial,
            drawdown: corporate.account.drawdown,
          }
        : undefined,
      skipped: corporate?.corporateRejected ?? 0,
    },
    {
      label: "Aksi korporasi + batas ATR",
      account: filter?.account,
      base: corporate?.combined,
      skipped: corporate?.combinedRejected ?? 0,
    },
  ];
  return (
    <section className="admin-inspection">
      <h2>Paper trading 2027 · Trailing 1 ATR</h2>
      <p>
        Modal awal {rupiah(CAPITAL)} per portofolio. Semua jalur memakai Rencana
        Sesi yang tercatat sebelum harga buka, dan membeli saham dengan jumlah
        lot yang sama. Satu kelompok posisi berjalan selama lima sesi bursa.
        Modal untuk posisi berikutnya memakai saldo yang lebih kecil agar jumlah
        lot tetap sama.
      </p>
      <p>
        Fee beli {pct(tradeCosts.buyFee * 100)}, fee jual{" "}
        {pct(tradeCosts.sellFee * 100)} dan slippage{" "}
        {pct(tradeCosts.slippage * 100)} per sisi untuk rencana saat ini. Nilai
        portofolio memakai harga tutup harian setelah biaya jual. Pengisian
        order disimulasikan dari candle harian Yahoo.
      </p>
      <p>
        Filter gabungan menambahkan batas ATR {ATR_LIMIT}% dari harga tutup saat
        sinyal. Anggaran posisi yang tersaring tetap di kas.
      </p>
      {report?.blocked && (
        <p className="admin-alert" role="status">
          Pembaruan tertahan di {day(report.blocked.date)} ·{" "}
          {report.blocked.code} · {report.blocked.reason}. Semua portofolio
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
        <details>
          <summary>Pembanding tutup H+5 sejak awal</summary>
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
        </details>
      ) : (
        <p>Hasil neto dan drawdown tersedia setelah transaksi pertama.</p>
      )}
      <section>
        <h3>Trailing 1 ATR · Dengan dan tanpa filter</h3>
        {corporate && (
          <p>
            Perbandingan sejak {day(corporate.since)} ·{" "}
            {number(corporate.offered)} posisi tersedia pada sinyal yang sama.
          </p>
        )}
        <div
          className="admin-table"
          tabIndex={0}
          role="region"
          aria-label="Tiga jalur trailing 1 ATR"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Filter</th>
                <th scope="col">Tersaring</th>
                <th scope="col">Nilai portofolio</th>
                <th scope="col">Hasil neto</th>
                <th scope="col">Drawdown maksimum</th>
              </tr>
            </thead>
            <tbody>
              {variants.map(({ label, account, base, skipped }) => {
                const ready = corporate?.offered && account && base;
                return (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{ready ? number(skipped) : "—"}</td>
                    <td>{ready ? rupiah(account.equity) : "—"}</td>
                    <td>
                      {ready && account
                        ? pct(100 * (account.equity / ready.initial - 1))
                        : "—"}
                    </td>
                    <td>{ready ? pct(ready.drawdown) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <small>
          Drawdown dihitung dari nilai penutupan harian selama periode
          pembanding.
        </small>
        {!!filter?.rejected.length && (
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
