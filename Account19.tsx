import { useState } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  UserRound,
  ArrowRight,
  Wallet,
  ChartNoAxesCombined,
  ShieldCheck,
  Copy,
  Check,
  LockKeyhole,
} from "lucide-react";
type Call = (path: string, body?: object) => Promise<any>;
function Password({ label, field }: { label: string; field: string }) {
  const [visible, set] = useState(false);
  return (
    <label>
      {label}
      <div className="field19">
        <LockKeyhole />
        <input
          autoComplete={field === "login" ? "current-password" : "new-password"}
          placeholder={
            field === "login" ? "Masukkan kata sandi" : "Minimal 10 karakter"
          }
          required
          minLength={10}
          maxLength={128}
          name={field}
          type={visible ? "text" : "password"}
        />
        <button
          type="button"
          aria-label={
            visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
          }
          aria-pressed={visible}
          onClick={() => set(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </label>
  );
}
export function Backup({ value, done }: { value: string; done: () => void }) {
  const [copied, set] = useState(false);
  return (
    <div className="backup19">
      <KeyRound />
      <h2>Simpan kode pemulihan</h2>
      <p>
        Gunakan kode ini jika lupa kata sandi. Simpan secara pribadi. Kode lama
        sudah tidak berlaku.
      </p>
      <code>{value}</code>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set(true);
          } catch {
            window
              .getSelection()
              ?.selectAllChildren(document.querySelector(".backup19 code")!);
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Tersalin" : "Salin kode"}
      </button>
      <button className="primary" onClick={done}>
        Sudah saya simpan
      </button>
    </div>
  );
}
export function Auth({
  setup,
  api,
  enter,
  problem,
  retry,
}: {
  setup: boolean | null;
  api: Call;
  enter: () => Promise<void>;
  problem: string;
  retry: () => void;
}) {
  const [mode, change] = useState(setup ? "register" : "login"),
    [error, note] = useState(""),
    [busy, wait] = useState(false),
    [key, save] = useState("");
  const reset = mode === "reset",
    login = mode === "login";
  function go(s: string) {
    change(s);
    note("");
  }
  return (
    <div className="auth19">
      <aside>
        <div className="brand19">
          <Wallet /> Demo Trade
        </div>
        <h1>
          Belajar trading
          <br />
          dengan uang virtual.
        </h1>
        <p>Coba strategi dengan harga saham dari data penutupan bursa.</p>
        <ul>
          <li>
            <Wallet />
            Saldo awal Rp100 juta
          </li>
          <li>
            <ChartNoAxesCombined />
            Pantau untung dan rugi
          </li>
          <li>
            <ShieldCheck />
            Tanpa memakai uang asli
          </li>
        </ul>
      </aside>
      <div className="access19">
        {key ? (
          <Backup
            value={key}
            done={() => {
              if (reset) {
                save("");
                go("login");
                note("Kata sandi berhasil diganti. Silakan masuk.");
              } else void enter().catch((e) => note(e.message));
            }}
          />
        ) : setup === null ? (
          <button onClick={retry}>{problem || "Memeriksa akun…"}</button>
        ) : (
          <>
            {!reset && (
              <div className="tabs19">
                <button onClick={() => go("login")} aria-pressed={login}>
                  Masuk
                </button>
                <button onClick={() => go("register")} aria-pressed={!login}>
                  Daftar
                </button>
              </div>
            )}
            <h1>
              {reset
                ? "Ganti kata sandi"
                : login
                  ? "Selamat datang"
                  : "Buat akun pribadi"}
            </h1>
            <p>
              {reset
                ? "Masukkan kode pemulihan yang Anda simpan."
                : login
                  ? "Masuk untuk membuka portofolio virtual Anda."
                  : "Akun hanya tersimpan di komputer ini."}
            </p>
            {!login && !reset && !setup ? (
              <>
                <p>
                  Komputer ini sudah punya akun. Gunakan akun yang ada agar
                  portofolio tetap tersimpan.
                </p>
                <button className="primary" onClick={() => go("login")}>
                  Kembali ke halaman masuk
                </button>
              </>
            ) : (
              <form
                key={mode}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  const data = new FormData(e.currentTarget);
                  const password = data.get(login ? "login" : "password");
                  if (!login && password !== data.get("confirm")) {
                    note("Kedua kata sandi belum sama.");
                    return;
                  }
                  wait(true);
                  note("");
                  try {
                    if (login && setup)
                      throw Error(
                        "Belum ada akun di komputer ini. Pilih Daftar.",
                      );
                    const result = await api(reset ? "reset" : "login", {
                      name: data.get("name"),
                      password,
                      create: !login && !reset,
                      key: data.get("key"),
                    });
                    if (result.recovery) save(result.recovery);
                    else await enter();
                  } catch (e) {
                    note((e as Error).message);
                  } finally {
                    wait(false);
                  }
                }}
              >
                <label>
                  Nama pengguna
                  <div className="field19">
                    <UserRound />
                    <input
                      name="name"
                      autoComplete="username"
                      placeholder="Nama pengguna Anda"
                      minLength={2}
                      maxLength={40}
                      pattern="[A-Za-z0-9_.\-]+"
                      required
                      title="Gunakan huruf, angka, titik, garis bawah atau tanda hubung"
                    />
                  </div>
                </label>
                {reset && (
                  <label>
                    Kode pemulihan
                    <div className="field19">
                      <KeyRound />
                      <input
                        required
                        name="key"
                        autoComplete="off"
                        placeholder="Tempel kode pemulihan"
                      />
                    </div>
                  </label>
                )}
                <Password
                  label={reset ? "Kata sandi baru" : "Kata sandi"}
                  field={login ? "login" : "password"}
                />
                {!login && (
                  <Password label="Ulangi kata sandi" field="confirm" />
                )}
                {login && (
                  <button
                    type="button"
                    className="link19"
                    onClick={() => go("reset")}
                  >
                    Lupa kata sandi?
                  </button>
                )}
                <button disabled={busy} className="primary">
                  {busy
                    ? "Sebentar…"
                    : reset
                      ? "Simpan kata sandi"
                      : login
                        ? "Masuk"
                        : "Daftar dan masuk"}{" "}
                  <ArrowRight />
                </button>
                {reset && (
                  <button
                    type="button"
                    className="link19"
                    onClick={() => go("login")}
                  >
                    Kembali ke halaman masuk
                  </button>
                )}
              </form>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
export function Equity({
  curve,
  initial,
}: {
  curve: [number, number | null][];
  initial: number;
}) {
  const [at, select] = useState<number | null>(null);
  const series: [[number, number], ...[number, number][]] = [
    [0, initial],
    ...curve.filter((r): r is [number, number] => r[1] !== null),
  ];
  const values = series.map((x) => x[1]),
    lo = Math.min(...values),
    hi = Math.max(...values);
  const x = (i: number) => 10 + (i * 780) / Math.max(1, series.length - 1),
    y = (v: number) => (hi === lo ? 64 : 112 - (96 * (v - lo)) / (hi - lo));
  const idx = at !== null && series[at] ? at : series.length - 1;
  const [t, v] = series[idx];
  const fmt = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
  const date = (n: number) =>
    n
      ? new Date(n * 1000).toLocaleDateString("id-ID", {
          timeZone: "UTC",
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : "Modal awal";
  const color = values.at(-1)! >= initial ? "#35d9a1" : "#ff8193";
  return (
    <section className="equity19">
      <h2>
        Perkembangan portofolio{" "}
        <span>
          {date(t)} · {fmt(v)}
        </span>
      </h2>
      <svg
        viewBox="0 0 800 130"
        role="img"
        aria-label="Nilai portofolio per hari"
        onPointerLeave={() => select(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          select(
            Math.round(
              Math.max(
                0,
                Math.min(
                  1,
                  (((e.clientX - r.left) * 800) / r.width - 10) / 780,
                ),
              ) *
                (series.length - 1),
            ),
          );
        }}
      >
        {[16, 64, 112].map((i) => (
          <path key={i} d={"M10 " + i + "H790"} stroke="#233748" />
        ))}
        <path
          d={"M10 " + y(initial) + "H790"}
          stroke="#708499"
          strokeDasharray="4 5"
        />
        <polyline
          points={values.map((a, i) => x(i) + "," + y(a)).join(" ")}
          stroke={color}
          strokeWidth="2.5"
          fill="none"
        />
        <circle cx={x(idx)} cy={y(v)} r="5" fill={color} />
      </svg>
      <div className="axis19">
        <small>Modal awal · {fmt(initial)}</small>
        <small>
          {date(series.at(-1)![0])} · {fmt(values.at(-1)!)}
        </small>
      </div>
      <small>
        Kas dan nilai saham saat penutupan. Hari tanpa harga lengkap tidak
        ditampilkan.
      </small>
    </section>
  );
}
