import { useState } from "react";
import { backtest, triggers, type Candle, type Trade } from "./engine";
const pct = (n: number) =>
  n.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + "%";
const time = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
export function Lab({
  market,
  blocked,
  initial,
  running,
}: {
  market: Record<string, Candle[]>;
  blocked: Set<string>;
  initial: string;
  running: boolean;
}) {
  const [scope, pick] = useState(initial),
    [strategy, select] = useState("Semua"),
    [hold, change] = useState(5),
    [cost, fee] = useState("40");
  const [result, set] = useState<{
    trades: Trade[];
    gaps: number;
    count: number;
    excluded: number;
  } | null>(null);
  function run() {
    const trades: Trade[] = [];
    let gaps = 0,
      count = 0,
      excluded = 0;
    for (const [code, b] of Object.entries(market)) {
      if (scope !== "*" && scope !== code) continue;
      if (blocked.has(code) || b.length < 21 + hold) {
        excluded++;
        continue;
      }
      const r = backtest(code, b, strategy, hold, +cost);
      trades.push(...r.trades);
      gaps += r.gaps;
      count++;
    }
    set({
      trades: trades.sort((a, b) => b.time - a.time),
      gaps,
      count,
      excluded,
    });
  }
  const trades = result?.trades || [],
    n = trades.length,
    wins = trades.filter((t) => t.net > 0),
    sum = (ts: Trade[]) => ts.reduce((s, t) => s + t.net, 0),
    profit = sum(wins),
    loss = profit - sum(trades);
  return (
    <>
      <h1>
        Backtest <small>Candle 1 menit</small>
      </h1>
      <section>
        <div className="tools" onChange={() => set(null)}>
          <select
            aria-label="Cakupan"
            value={scope}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="*">Semua saham dimuat</option>
            {Object.keys(market)
              .sort()
              .map((k) => (
                <option key={k}>{k}</option>
              ))}
          </select>
          <select
            aria-label="Strategi"
            value={strategy}
            onChange={(e) => select(e.target.value)}
          >
            {["Semua", ...triggers].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Durasi"
            value={hold}
            onChange={(e) => change(+e.target.value)}
          >
            {[1, 5, 10, 15, 30].map((n) => (
              <option key={n} value={n}>
                Tahan {n} menit
              </option>
            ))}
          </select>
          <label>
            Biaya total (bps){" "}
            <input
              style={{ width: 94 }}
              type="number"
              min="0"
              value={cost}
              onChange={(e) => fee(e.target.value)}
            />
          </label>
          <button
            className="primary"
            style={{ width: "auto" }}
            disabled={
              running ||
              cost === "" ||
              +cost < 0 ||
              !Number.isFinite(+cost) ||
              (!market[scope] && scope !== "*")
            }
            onClick={run}
          >
            Jalankan backtest
          </button>
        </div>
        {running
          ? "Jeda pemindaian untuk menguji data yang sudah dimuat."
          : "Beli simulasi pada pembukaan menit berikutnya, jual saat menit terakhir periode tahan ditutup. Biaya contoh 40 bps = 0,40% untuk beli dan jual termasuk selisih eksekusi."}
      </section>
      {result && (
        <>
          <div className="stats">
            {["Transaksi", "Win rate", "Rata-rata bersih", "Profit factor"].map(
              (k, i) => (
                <section key={k}>
                  {k}
                  <h1>
                    {
                      [
                        n,
                        n ? pct((wins.length * 100) / n) : "—",
                        n ? pct(sum(trades) / n) : "—",
                        loss > 0 ? (profit / loss).toFixed(2) : "—",
                      ][i]
                    }
                  </h1>
                </section>
              ),
            )}
          </div>
          <div className="grid">
            <section>
              <h2>Riwayat transaksi · WIB</h2>
              <div style={{ maxHeight: 470, overflow: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Kode",
                        "Tanggal",
                        "Sinyal",
                        "Setup",
                        "Masuk",
                        "Keluar",
                        "Bersih",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {trades.map((t) => (
                      <tr key={t.code + t.time}>
                        <td>
                          <b>{t.code}</b>
                        </td>
                        <td>
                          {new Date(t.time * 1000).toISOString().slice(0, 10)}
                        </td>
                        <td>{time(t.time)}</td>
                        <td>{t.setup}</td>
                        <td>
                          {time(t.entryTime)} · {t.entry}
                        </td>
                        <td>
                          {time(t.exitTime)} · {t.exit}
                        </td>
                        <td className={t.net > 0 ? "gain" : "loss"}>
                          {pct(t.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!n && <p>Tidak ada transaksi yang memenuhi syarat.</p>}
            </section>
            <section>
              <h2>Hasil per strategi</h2>
              <table>
                <thead>
                  <tr>
                    <th>Setup</th>
                    <th>Jumlah</th>
                    <th>Rata-rata</th>
                  </tr>
                </thead>
                <tbody>
                  {triggers.map((k) => {
                    const a = trades.filter((t) => t.setup === k);
                    return (
                      <tr key={k}>
                        <td>{k}</td>
                        <td>{a.length}</td>
                        <td>{a.length ? pct(sum(a) / a.length) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p>
                {result.count} saham diuji · {result.excluded} dikecualikan ·{" "}
                {result.gaps} sinyal dilewati karena jeda atau volume kosong.
              </p>
              <p>
                Setiap transaksi berbobot sama. Posisi antar saham bisa
                bersamaan. Hasil ini tidak mengukur pertumbuhan modal
                portofolio.
              </p>
            </section>
          </div>
        </>
      )}
    </>
  );
}
