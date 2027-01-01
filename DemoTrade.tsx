import { useEffect, useState, type ReactNode } from "react";
import { initial } from "./paper";
import { day } from "./rating";
import { LockKeyhole, Wallet } from "lucide-react";

type Side = "Beli" | "Jual";
type Portfolio = {
  name: string;
  cash: number;
  initial: number;
  session: number;
  quotes: Record<string, number>;
  positions: {
    code: string;
    lots: number;
    cost: number;
    sl: number | null;
    tp: number | null;
  }[];
  trades: {
    stamp: number;
    session: number;
    code: string;
    side: Side;
    lots: number;
    price: number;
    amount: number;
    pnl: number | null;
  }[];
  paper: ReturnType<typeof initial> | null;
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
  const res = await fetch("/api/virtual/" + path, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Sahamlens": "virtual" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && path !== "login") throw Error("Silakan masuk");
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Periksa isian dan server lokal",
    );
  return data;
}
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
  async function load() {
    const a: Portfolio = await api("account");
    set(a);
  }
  function error(e: unknown) {
    const text = e instanceof Error ? e.message : String(e);
    if (text === "Silakan masuk") {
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
      <section className="gate18">
        <LockKeyhole size={30} />
        <h1>Demo Trade</h1>
        {setup === null ? (
          <p>Memeriksa akun lokal…</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void act(async () => {
                await api("login", {
                  name: data.get("name"),
                  password: data.get("password"),
                  create: setup,
                });
                select("Portofolio");
                await load();
                create(false);
              });
            }}
          >
            <p>
              {setup
                ? "Buat akun pribadi di komputer ini. Saldo awal virtual Rp100.000.000."
                : "Masuk untuk membuka portofolio virtual."}
            </p>
            <label>
              Nama pengguna
              <input
                required
                name="name"
                autoComplete="username"
                minLength={2}
                maxLength={40}
                pattern="[A-Za-z0-9_.\-]+"
              />
            </label>
            <label>
              Kata sandi lokal
              <input
                required
                name="password"
                type="password"
                minLength={10}
                maxLength={128}
                autoComplete={setup ? "new-password" : "current-password"}
              />
            </label>
            <p>
              Minimal 10 karakter. Gunakan kata sandi khusus untuk simulasi ini.
            </p>
            <button className="primary" disabled={busy}>
              {setup ? "Buat akun & masuk" : "Masuk"}
            </button>
          </form>
        )}
        {message && (
          <p role="alert">
            {message} <button onClick={check}>Periksa lagi</button>
          </p>
        )}
      </section>
    );
  const a = account,
    price = a.quotes[code],
    position = a.positions.find((x) => x.code === code);
  const gross = price * Number(lots) * 100;
  const amount = Math.round(
    gross * (side === "Beli" ? 1.0015 * 1.001 : 0.9975 * 0.999),
  );
  const valued = a.positions.every((x) => !!a.quotes[x.code]);
  const value = a.positions.reduce(
    (v, x) => v + a.quotes[x.code] * 100 * x.lots,
    0,
  );
  function choose(k: string, s: Side) {
    pick(k);
    order(s);
    size("1");
    stop("");
    target("");
    select("Portofolio");
  }
  const levels = {
    entry: position ? position.cost / (100 * position.lots) : price,
    sl: Number(sl) || position?.sl || undefined,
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
          {["Portofolio", "Riwayat", "Validasi 2027"].map((t) => (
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
          ))}
          <button disabled={busy} onClick={() => act(load)}>
            Muat ulang
          </button>
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api("logout", {});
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
      {message && <p role="status">{message}</p>}
      {tab === "Validasi 2027" ? (
        <>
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
              ["Kas tersedia", rp(a.cash)],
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
          {tab === "Riwayat" ? (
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
                      <td>{t.side}</td>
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
              <div className="ticket18">
                <section>
                  <h2>
                    {code} · {price ? rp(price) : "Harga tidak tersedia"}
                  </h2>
                  {price && chart(code, levels)}
                  <small>
                    Entry menunjukkan biaya rata-rata posisi atau harga acuan
                    sebelum membeli. SL dan TP hanya penanda manual.
                  </small>
                </section>
                <section>
                  <h2>Order virtual</h2>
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
                        const result = await api("order", {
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
                          side +
                            " " +
                            code +
                            " · " +
                            lots +
                            " lot · " +
                            rp(result.amount),
                        );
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
                    {side === "Beli" && (
                      <div className="paper18">
                        <label>
                          SL
                          <input
                            type="number"
                            min="1"
                            value={sl}
                            onChange={(e) => stop(e.target.value)}
                          />
                        </label>
                        <label>
                          TP
                          <input
                            type="number"
                            min="1"
                            value={tp}
                            onChange={(e) => target(e.target.value)}
                          />
                        </label>
                      </div>
                    )}
                    <p>
                      Fee {side === "Beli" ? "0,15" : "0,25"}% + slippage 0,10%
                    </p>
                    <h2>{price ? rp(amount) : "—"}</h2>
                    <button
                      className="primary"
                      disabled={
                        busy || !price || !a.session || Number(lots) < 1
                      }
                    >
                      {side} virtual
                    </button>
                  </form>
                </section>
              </div>
              <section>
                <h2>Posisi terbuka</h2>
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
