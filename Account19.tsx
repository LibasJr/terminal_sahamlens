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
    [sent, inform] = useState(false),
    [error, note] = useState(""),
    [busy, wait] = useState(false),
    [key, save] = useState("");
  const reset = mode === "reset",
    login = mode === "login";
  function go(s: string) {
    if (busy) return;
    inform(false);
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
                  : "Daftar atau aktifkan akun"}
            </h1>
            <p>
              {reset
                ? "Masukkan kode pemulihan yang Anda simpan."
                : login
                  ? "Masuk untuk membuka portofolio virtual Anda."
                  : "Aktifkan email lama SahamLens atau daftarkan email baru."}
            </p>
            <form method="post"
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

                    const result = await api(reset ? "reset" : "login", {
                      name: data.get("name"),
                      otp: data.get("otp") ?? "",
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
                  {login || reset ? "Email atau nama pengguna lokal" : "Email"}
                  <div className="field19">
                    <UserRound />
                    <input name="name" type={login || reset ? "text" : "email"}
                      autoComplete="username" required minLength={2} maxLength={254}
                      readOnly={busy} onChange={() => {inform(false);note("");}} />
                  </div>
                </label>
                {!login && !reset && <>
                  <button className="link19" type="button" disabled={busy} onClick={async e=>{
                    const email = e.currentTarget.form?.elements.namedItem("name") as HTMLInputElement;
                    if (!email.reportValidity()) return;
                    wait(true);note("");
                    try {await api("otp",{email:email.value});inform(true);}
                    catch(err){note((err as Error).message);}
                    finally {wait(false);}
                  }}>{sent ? "Kirim ulang OTP" : "Kirim OTP ke email"}</button>
                  {sent && <p role="status">Periksa email. OTP berlaku 5 menit. Kirim ulang setelah 60 detik.</p>}
                  <label>Kode OTP
                    <div className="field19"><KeyRound />
                      <input required name="otp" inputMode="numeric" autoComplete="one-time-code"
                        pattern="[0-9]{6}" maxLength={6} placeholder="6 digit" />
                    </div>
                  </label>
                </>}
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
