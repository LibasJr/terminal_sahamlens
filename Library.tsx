import { useState, useEffect } from "react";
type Entry = {
  code: string;
  source: string;
  first: number;
  last: number;
  n: number;
  days: number;
};
const date = (x: number) => new Date(x * 1000).toISOString().slice(0, 10);
export function Library({
  load,
  live,
}: {
  load: (source: string, data: any) => void;
  live: () => void;
}) {
  const [list, set] = useState<Entry[]>([]),
    [symbols, type] = useState("BBCA,BBRI,BMRI,TLKM,ASII"),
    [source, pick] = useState("Yahoo"),
    [days, limit] = useState(5),
    [message, note] = useState(""),
    [busy, lock] = useState(false),
    [status, update] = useState("…");
  async function refresh() {
    const [db, ws] = await Promise.all([
      fetch("/api/library"),
      fetch("/api/stream"),
    ]);
    set(await db.json());
    update((await ws.json()).status);
  }
  useEffect(() => {
    refresh().catch(() => note("Server lokal tidak tersedia"));
  }, []);
  async function run(download: boolean) {
    lock(true);
    note("");
    try {
      const query = encodeURIComponent(
        symbols.trim().replaceAll(" ", "").toUpperCase(),
      );
      const res = await fetch(
        download
          ? "/api/import-week?symbols=" + query
          : "/api/history?symbols=" +
              query +
              "&source=" +
              source +
              "&days=" +
              days,
        { method: download ? "POST" : "GET" },
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.detail);
      if (download) {
        pick("Yahoo");
        await refresh();
        note(
          Object.keys(data.imported).length +
            " saham tersimpan. " +
            (data.missing.length
              ? "Tidak tersedia: " + data.missing.join(", ")
              : ""),
        );
      } else load(source, data);
    } catch (e) {
      note(String(e));
    } finally {
      lock(false);
    }
  }
  const selected = list.filter((x) => x.source === source);
  return (
    <>
      <div className="grid">
        <section>
          <h2>
            Database lokal　<small>SQLite</small>
          </h2>
          <div className="tools">
            <select
              aria-label="Sumber riwayat"
              value={source}
              onChange={(e) => pick(e.target.value)}
            >
              {["Yahoo", "CSV", "Invezgo"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <input
              aria-label="Kode historis"
              style={{ flex: 1 }}
              value={symbols}
              onChange={(e) => type(e.target.value)}
            />
            <select
              aria-label="Jumlah sesi"
              value={days}
              onChange={(e) => limit(+e.target.value)}
            >
              {[1, 5, 10, 20, 60].map((k) => (
                <option key={k} value={k}>
                  {k} sesi
                </option>
              ))}
            </select>
          </div>
          <div className="tools">
            <button disabled={busy} onClick={() => run(true)}>
              Unduh 5 sesi Yahoo
            </button>
            <button
              className="active"
              disabled={busy}
              onClick={() => run(false)}
            >
              Buka Backtest →
            </button>
          </div>
          {busy ? "Memuat…" : message}
          <p>
            {selected.length} simbol ·{" "}
            {selected.reduce((n, x) => n + x.n, 0).toLocaleString("id-ID")}{" "}
            candle tersimpan
          </p>
          <div style={{ maxHeight: 210, overflow: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Sesi</th>
                  <th>Awal</th>
                  <th>Akhir</th>
                  <th>Candle</th>
                </tr>
              </thead>
              <tbody>
                {selected.map((x) => (
                  <tr key={x.code} onClick={() => type(x.code)}>
                    <td>
                      <b>{x.code}</b>
                    </td>
                    <td>{x.days}</td>
                    <td>{date(x.first)}</td>
                    <td>{date(x.last)}</td>
                    <td>{x.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Invezgo · WebSocket</h2>
          <p className="notice">{status}</p>
          <p>
            Transaksi pasar reguler (RG). Harga transaksi terakhir tampil
            terpisah dari candle satu menit yang sudah selesai.
          </p>
          <p>
            Memerlukan akun Developer Elite dan konfigurasi di server. Tidak ada
            pengalihan otomatis ke Yahoo.
          </p>
          <button
            onClick={() => refresh().catch(() => note("Server tidak tersedia"))}
          >
            Perbarui status
          </button>{" "}
          <button
            className="active"
            disabled={status !== "Terhubung"}
            onClick={live}
          >
            Pantau Invezgo
          </button>
        </section>
      </div>
    </>
  );
}
