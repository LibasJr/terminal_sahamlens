import { Auth, Backup, Equity } from "./Account19";
import { useEffect, useState, type ReactNode } from "react";
import { initial } from "./paper";
import { PaperExitComparison, type PaperExitReport } from "./PaperExitComparison";
import { day } from "./rating";
import { LockKeyhole, Wallet } from "lucide-react";

type Side = "Beli" | "Jual";
type Portfolio = {
  name: string;
  cash: number;
  reserved: number;
  hasRecovery: boolean;
  curve: [number, number | null][];
  limits: {
    id: string;
    code: string;
    side: string;
    lots: number;
    price: number;
    start: number;
    status: string;
    filled: number | null;
    session: number | null;
  }[];
  initial: number;
  session: number;
  fresh: boolean;
  quotes: Record<string, number>;
  positions: {
    code: string;
    lots: number;
    cost: number;
    sl: number | null;
    tp: number | null;
    trail: number | null;
    peak: number | null;
    active: number | null;
  }[];
  trades: {
    stamp: number;
    reason: string | null;
    session: number;
    code: string;
    side: Side;
    lots: number;
    price: number;
    amount: number;
    pnl: number | null;
  }[];
  paper: ReturnType<typeof initial> | null;
  paperExits: PaperExitReport;
  message: string;
};
export type Levels = { entry?: number; sl?: number; tp?: number };
const num = (n: number) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const rp = (n: number) => "Rp " + num(Math.round(n));
const pl = (n: number) => (
  <span className={n < 0 ? "neg18" : "pos18"}>{rp(n)}</span>
);
async function api(path: string, body?: object) {
  if (!ready()) { unavailable(); throw Error("Offline"); }
  const res = await fetch("/api/virtual/" + path, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Sahamlens": "virtual" },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(e => { unavailable(); throw e; });
  if (res.status === 401 && path !== "login") throw Error("Silakan masuk");
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Periksa isian dan server lokal",
    );
  if (["login", "reset", "logout"].includes(path)) sessionChanged();
  if (path === "logout") { document.getElementById("root")?.setAttribute("hidden", ""); location.reload(); }
  return data;
}
import { ready, sessionChanged, unavailable } from "./connectivity";
export function DemoTrade({
  chart,
}: {
  chart: (code: string, levels: Levels) => ReactNode;
}) {
  const [account, set] = useState<Portfolio | null>(null),
    [setup, create] = useState<boolean | null>(null),
    [message, note] = useState(""),
    [busy, wait] = useState(false);
  const [tab, select] = useState("Portofolio"),
    [code, pick] = useState("BBCA"),
    [side, order] = useState<Side>("Beli"),
    [lots, size] = useState("1"),
    [sl, stop] = useState(""),
    [tp, target] = useState("");
  const [kind, method] = useState("Tutup"),
    [limit, bid] = useState(""),
    [trail, follow] = useState(""),
    [backup, save] = useState("");
  async function load() {
    const a: Portfolio = await api("account");
    set(a);
  }
  function error(e: unknown) {
    const text = e instanceof Error ? e.message : String(e);
    if (text === "Silakan masuk") {
      save("");
      set(null);
      create(false);
    }
    note(text);
  }
  function check() {
    api("status")
      .then((s) => (s.authenticated ? load() : create(s.setup)))
      .catch(error);
  }
  useEffect(() => {
    check();
  }, []);
  useEffect(() => {
    if (!account) return;
    const timer = setInterval(() => load().catch(error), 60000);
    return () => clearInterval(timer);
  }, [!!account]);
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    note("");
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  if (!account)
    return (
      <Auth
        key={String(setup)}
        api={api}
        setup={setup}
        problem={message}
        retry={check}
        enter={async () => {
          select("Portofolio");
          note("");
          await load();
          create(false);
        }}
      />
    );
  const a = account,
    price = a.quotes[code],
    position = a.positions.find((x) => x.code === code);
  const gross = (kind === "Limit" ? Number(limit) : price) * Number(lots) * 100;
  const amount = Math.round(
    gross * (side === "Beli" ? 1.0015 * 1.001 : 0.9975 * 0.999),
  );
  const valued = a.positions.every((x) => !!a.quotes[x.code]);
  const value = a.positions.reduce(
    (v, x) => v + a.quotes[x.code] * 100 * x.lots,
    0,
  );
  function choose(k: string, s: Side) {
    method("Tutup");
    bid("");
    follow("");
    pick(k);
    order(s);
    size("1");
    stop("");
    target("");
    select("Portofolio");
  }
  const levels = {
    entry:
      kind === "Limit"
        ? Number(limit)
        : position
          ? position.cost / (100 * position.lots)
          : price,
    sl:
      Number(sl) ||
      Math.max(
        position?.sl || 0,
        (position?.peak || 0) * (1 - (position?.trail || 100) / 100),
      ) ||
      undefined,
    tp: Number(tp) || position?.tp || undefined,
  };
  const p = a.paper;
  return (
    <article className="demo18">
      <div className="headline">
        <h1>
          <Wallet size={21} /> Demo Trade
        </h1>
        <div className="tools">
          {["Portofolio", "Pesanan", "Riwayat", "Validasi 2027", "Akun"].map(
            (t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => {
                  select(t);
                  note("");
                }}
              >
                {t}
              </button>
            ),
          )}
          <button disabled={busy} onClick={() => act(load)}>
            Muat ulang
          </button>
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api("logout", {});
                save("");
                choose("BBCA", "Beli");
                set(null);
                create(false);
              })
            }
          >
            Keluar · {a.name}
          </button>
        </div>
      </div>
      <p>
        SIMULASI LOKAL　/　Yahoo · penutupan{" "}
        {a.session ? day(a.session) : "belum tersedia"}　/　Tidak ada order ke
        sekuritas
      </p>
      {!a.fresh && <p role="alert">Harga belum tersedia atau sudah lama. Order baru dinonaktifkan.</p>}
      {message && <p role="status">{message}</p>}
      {tab === "Akun" ? (
        <section>
          <h2>Keamanan akun · {a.name}</h2>
          {backup ? (
            <Backup value={backup} done={() => save("")} />
          ) : (
            <>
              <p>
                {a.hasRecovery
                  ? "Jika kode lama hilang, buat kode baru. Kode sebelumnya akan berhenti berlaku."
                  : "Buat kode pemulihan sekarang agar Anda bisa mengganti kata sandi jika lupa."}
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    save((await api("recovery", {})).recovery);
                    await load();
                  })
                }
              >
                Buat kode pemulihan
              </button>
            </>
          )}
        </section>
      ) : tab === "Validasi 2027" ? (
        <>
          <PaperExitComparison report={a.paperExits} />
          <section>
            <h2>Paper trading otomatis · empat strategi tetap</h2>
            <p>
              {a.message} · {p?.last || "Belum ada transaksi 2027"} ·{" "}
              {p?.sessions ?? 0} sesi
            </p>
            <p>
              Setiap strategi memakai Rp10 juta terpisah dengan risiko 0,5% per
              posisi. Server lokal memeriksa Yahoo setelah pukul 17.00 WIB pada
              hari kerja. Seleksi setiap lima sesi, order limit untuk sesi
              berikutnya, trailing stop ATR dan keluar maksimal H+5.
            </p>
          </section>
          <div className="paper18">
            {(p?.accounts ?? initial().accounts).map((x, i) => (
              <section key={i}>
                <h2>
                  {x.name} · {x.dip} / {x.width} ATR
                </h2>
                <p>Ekuitas virtual</p>
                <h1>{rp(x.equity)}</h1>
                <p>
                  Kas {rp(x.cash)} · {x.wins}/{x.closed} untung · DD{" "}
                  {p ? num(x.dd) + "%" : "—"}
                </p>
                {x.orders.map((o) => (
                  <p key={o.code}>
                    {o.code} · {o.lots} lot ·{" "}
                    {o.entry ? "Entry " + o.entry : "Limit " + o.limit} · SL{" "}
                    {o.stop}
                  </p>
                ))}
                <details>
                  <summary>Jurnal otomatis ({x.log.length})</summary>
                  {x.log
                    .slice()
                    .reverse()
                    .map((r, j) => (
                      <p key={j}>
                        {r.date} · {r.code} · {r.event} {r.lots} lot @{" "}
                        {num(r.price)} {r.pnl !== 0 && pl(r.pnl)}
                      </p>
                    ))}
                </details>
              </section>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="stats">
            {[
              ["Total portofolio", valued ? rp(a.cash + value) : "—"],
              ["Kas tersedia", rp(a.cash - a.reserved)],
              ["Nilai saham", valued ? rp(value) : "—"],
              [
                "Laba / rugi total",
                valued ? pl(a.cash + value - a.initial) : "—",
              ],
            ].map(([title, n], i) => (
              <section key={i}>
                {title}
                <h1>{n}</h1>
              </section>
            ))}
          </div>
          {tab === "Pesanan" ? (
            <section>
              <h2>Pesanan limit</h2>
              <p>
                Pesanan diproses memakai data harian yang tersedia setelah
                penutupan. Jika batas rugi atau target untung tercapai, terminal
                menjual seluruh posisi dan membatalkan pesanan lain untuk kode
                yang sama.
              </p>
              <p>
                Kas yang disisihkan {rp(a.reserved)}. Pesanan tetap aktif sampai
                terisi atau Anda batalkan.
              </p>
              {!a.limits.length ? (
                <p>Belum ada pesanan limit.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      {[
                        "Kode",
                        "Aksi",
                        "Lot",
                        "Harga limit",
                        "Mulai",
                        "Status",
                        "Harga terisi",
                        "",
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {a.limits.map((x) => (
                      <tr key={x.id}>
                        <td>{x.code}</td>
                        <td>{x.side}</td>
                        <td>{x.lots}</td>
                        <td>{rp(x.price)}</td>
                        <td>{day(x.start)}</td>
                        <td>
                          {x.status} {x.session ? day(x.session) : ""}
                        </td>
                        <td>{x.filled ? rp(x.filled) : "—"}</td>
                        <td>
                          {x.status === "Menunggu" && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                act(async () => {
                                  await api("cancel", { id: x.id });
                                  await load();
                                })
                              }
                            >
                              Batalkan
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ) : tab === "Riwayat" ? (
            <section>
              <h2>100 transaksi terakhir</h2>
              <table>
                <thead>
                  <tr>
                    {[
                      "Waktu WIB",
                      "Sesi harga",
                      "Kode",
                      "Aksi",
                      "Lot",
                      "Harga",
                      "Neto",
                      "Laba / rugi",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.trades.map((t, i) => (
                    <tr key={i}>
                      <td>
                        {new Date(t.stamp * 1000).toLocaleString("id-ID", {
                          timeZone: "Asia/Jakarta",
                        })}
                      </td>
                      <td>{day(t.session)}</td>
                      <td>{t.code}</td>
                      <td>
                        {t.side} · {t.reason || "Harga tutup"}
                      </td>
                      <td>{t.lots}</td>
                      <td>{num(t.price)}</td>
                      <td>{rp(t.amount)}</td>
                      <td>{t.pnl === null ? "—" : pl(t.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!a.trades.length && <p>Belum ada transaksi.</p>}
            </section>
          ) : (
            <>
              {!a.hasRecovery && (
                <p role="status">
                  Belum punya kode untuk memulihkan kata sandi?{" "}
                  <button onClick={() => select("Akun")}>
                    Buat kode di Akun
                  </button>
                </p>
              )}
              <div className="ticket18">
                <div>
                  <section>
                    <h2>
                      {code} · {price ? rp(price) : "Harga tidak tersedia"}
                    </h2>
                    {price && chart(code, levels)}
                    <small>
                      Entry menunjukkan biaya rata-rata posisi atau harga acuan
                      sebelum membeli. Garis mengikuti isian Anda. Batas
                      otomatis berlaku setelah disimpan.
                    </small>
                  </section>
                  <Equity curve={a.curve} initial={a.initial} />
                  <details className="legend18">
                    <summary>Kapan saham saya dijual otomatis?</summary>
                    <p>
                      SL menjual saham saat harga turun ke batas rugi. TP
                      menjual saat harga mencapai target untung. Trailing stop
                      menaikkan batas jual saat harga tutup membuat rekor baru
                      sejak diaktifkan.
                    </p>
                    <p>
                      Jika harga pembukaan sudah melewati batas, simulasi
                      memakai harga buka. Jika batas rugi dan target tersentuh
                      pada hari yang sama dan urutannya tidak diketahui,
                      simulasi memakai batas rugi. Hari tanpa data transaksi
                      dilewati.
                    </p>
                  </details>
                </div>
                <section>
                  <h2>
                    {kind === "Atur"
                      ? "Jual otomatis · " + code
                      : "Order virtual"}
                  </h2>
                  <div className="tools">
                    {(["Beli", "Jual"] as const).map((x) => (
                      <button
                        className={side === x ? "active" : ""}
                        key={x}
                        onClick={() => choose(code, x)}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        if (!a.fresh) throw Error("Perbarui harga sebelum transaksi");
                        if (kind === "Atur") {
                          await api("protect", {
                            code,
                            sl: Number(sl) || null,
                            tp: Number(tp) || null,
                            trail: Number(trail) || null,
                          });
                          await load();
                          note(
                            "Pengaturan jual otomatis disimpan untuk " + code,
                          );
                          choose(code, "Beli");
                          return;
                        }
                        const result = await api("order", {
                          limit: kind === "Limit" ? Number(limit) : null,
                          trail: Number(trail) || null,
                          code,
                          side,
                          lots: Number(lots),
                          price,
                          session: a.session,
                          sl: sl ? Number(sl) : null,
                          tp: tp ? Number(tp) : null,
                          nonce: crypto.randomUUID(),
                        });
                        await load();
                        note(
                          result.pending
                            ? "Pesanan limit disimpan. Lihat menu Pesanan."
                            : side +
                                " " +
                                code +
                                " · " +
                                lots +
                                " lot · " +
                                rp(result.amount),
                        );
                        method("Tutup");
                        follow("");
                        bid("");
                        size("1");
                        stop("");
                        target("");
                      });
                    }}
                  >
                    <label>
                      Kode saham
                      <input
                        list="codes18"
                        required
                        maxLength={4}
                        value={code}
                        onChange={(e) =>
                          choose(e.target.value.toUpperCase(), side)
                        }
                      />
                    </label>
                    <datalist id="codes18">
                      {Object.keys(a.quotes).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </datalist>
                    {kind !== "Atur" && (
                      <>
                        <label>
                          Cara transaksi
                          <select
                            value={kind}
                            onChange={(e) => method(e.target.value)}
                          >
                            <option value="Tutup">
                              Langsung pada harga tutup
                            </option>
                            <option value="Limit">
                              Tunggu harga pilihan (limit)
                            </option>
                          </select>
                        </label>
                        {kind === "Limit" && (
                          <label>
                            Harga limit (Rp)
                            <input
                              type="number"
                              required
                              min="1"
                              max="1000000000"
                              value={limit}
                              onChange={(e) => bid(e.target.value)}
                            />
                            <small>
                              {side === "Beli"
                                ? "Beli pada harga ini atau lebih rendah."
                                : "Jual pada harga ini atau lebih tinggi."}
                            </small>
                          </label>
                        )}
                        <label>
                          Lot · dimiliki {position?.lots ?? 0}
                          <input
                            type="number"
                            required
                            min="1"
                            max="1000000"
                            value={lots}
                            onChange={(e) => size(e.target.value)}
                          />
                        </label>
                      </>
                    )}
                    {side === "Beli" && (
                      <div className="paper18">
                        <label>
                          Batas rugi (SL)
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={sl}
                            onChange={(e) => stop(e.target.value)}
                          />
                        </label>
                        <label>
                          Target (TP)
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={tp}
                            onChange={(e) => target(e.target.value)}
                          />
                        </label>
                      </div>
                    )}
                    {side === "Beli" && (
                      <>
                        <label>
                          Trailing stop (%)
                          <input
                            type="number"
                            step=".01"
                            min=".01"
                            max="99.99"
                            value={trail}
                            onChange={(e) => follow(e.target.value)}
                            placeholder="Opsional"
                          />
                        </label>
                        <small>
                          Contoh 5% berarti jual jika harga turun 5% dari harga
                          tutup tertinggi sejak diaktifkan. Berlaku untuk
                          seluruh posisi.{" "}
                          {kind === "Atur"
                            ? "Kosongkan semua untuk menonaktifkan. Menyimpan akan memulai ulang acuan."
                            : "Isian baru mengganti aturan lama saat pembelian terjadi."}
                        </small>
                      </>
                    )}
                    {kind !== "Atur" && (
                      <>
                        <p>
                          Fee {side === "Beli" ? "0,15" : "0,25"}% + slippage
                          0,10%
                        </p>
                        <h2>{price && amount ? rp(amount) : "—"}</h2>
                      </>
                    )}
                    <button
                      className="primary"
                      disabled={
                        busy || !a.fresh || !price || !a.session || Number(lots) < 1
                      }
                    >
                      {kind === "Atur"
                        ? "Simpan jual otomatis"
                        : kind === "Limit"
                          ? "Pasang limit " + side.toLowerCase()
                          : side + " virtual"}
                    </button>
                  </form>
                </section>
              </div>
              <section>
                <h2>Posisi terbuka</h2>
                <p>
                  Harga diperiksa setelah bursa tutup. Pesanan sebelum pukul
                  09.00 WIB dapat berlaku hari itu. Setelahnya mulai sesi
                  berikutnya. Untuk pembelian limit, jual otomatis mulai sesi
                  setelah pembelian.
                </p>
                {!a.positions.length ? (
                  <p>
                    Belum ada posisi. Beli saham dengan saldo virtual untuk
                    memulai.
                  </p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Kode",
                          "Lot",
                          "Rata-rata",
                          "Terakhir",
                          "Nilai",
                          "Laba / rugi",
                          "SL",
                          "TP",
                          "Jual otomatis",
                          "",
                        ].map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {a.positions.map((x) => {
                        const v = a.quotes[x.code] * x.lots * 100;
                        return (
                          <tr key={x.code}>
                            <td>
                              <button onClick={() => choose(x.code, "Beli")}>
                                {x.code}
                              </button>
                            </td>
                            <td>{x.lots}</td>
                            <td>{num(x.cost / (100 * x.lots))}</td>
                            <td>{a.quotes[x.code] ?? "—"}</td>
                            <td>{v ? rp(v) : "—"}</td>
                            <td>{v ? pl(v - x.cost) : "—"}</td>
                            <td>{x.sl ?? "—"}</td>
                            <td>{x.tp ?? "—"}</td>
                            <td>
                              {x.active
                                ? "Mulai " + day(x.active)
                                : "Tidak aktif"}{" "}
                              {x.trail
                                ? " · " +
                                  x.trail +
                                  "% · batas " +
                                  num(x.peak! * (1 - x.trail / 100))
                                : ""}{" "}
                              <button
                                onClick={() => {
                                  choose(x.code, "Beli");
                                  method("Atur");
                                  stop(String(x.sl ?? ""));
                                  target(String(x.tp ?? ""));
                                  follow(String(x.trail ?? ""));
                                  document
                                    .querySelector(".ticket18")
                                    ?.scrollIntoView();
                                }}
                              >
                                Atur
                              </button>
                            </td>
                            <td>
                              <button onClick={() => choose(x.code, "Jual")}>
                                Jual
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            </>
          )}
        </>
      )}
    </article>
  );
}
