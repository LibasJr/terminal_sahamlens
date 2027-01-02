import { useEffect, useState } from "react";
import { ArrowUpRight, Globe, Landmark, RefreshCw } from "lucide-react";

type Observation = {
  value: number;
  date: string;
  period?: string;
  previous: number | null;
  previousDate?: string | null;
  previousPeriod?: string | null;
  source: string;
  url: string;
  status: "provider" | "cached" | "published" | "archive";
};
type Indicator = {
  key: string;
  label: string;
  unit: string;
  detail: string;
  observation: Observation | null;
  change: number | null;
  changeUnit: string;
};
type Dashboard = {
  market: Indicator[];
  domestic: Indicator[];
  marketChecked: number;
  domesticChecked: number;
};
const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const dateFmt = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const dateLabel = (value: string) => dateFmt.format(new Date(value));
const checkedFmt = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});
const status = {
  provider: "Dari penyedia",
  cached: "Cache terakhir",
  published: "Arsip publik",
  archive: "Arsip lokal",
};

function Move({ value, unit }: { value: number | null; unit: string }) {
  if (value === null) return <span className="macro-muted">—</span>;
  const sign = value > 0 ? "+" : "";
  const movement =
    value > 0 ? "macro-up" : value < 0 ? "macro-down" : "macro-muted";
  return (
    <span className={movement}>
      {sign}
      {fmt(value)}
      {unit === "%" ? "%" : " " + unit}
    </span>
  );
}

function Source({ obs }: { obs: Observation }) {
  return (
    <a href={obs.url} target="_blank" rel="noreferrer">
      {obs.source} <ArrowUpRight size={12} aria-hidden="true" />
    </a>
  );
}

export function Macro() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError(false);
    fetch("/api/macro", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw Error("Data makro belum bisa dibaca.");
        const snapshot: Dashboard = await response.json();
        if (!controller.signal.aborted) setData(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [refresh]);

  const official = new Map(data?.domestic.map((row) => [row.key, row]));
  const rate = official.get("BI_RATE")?.observation;
  const inflation = official.get("INFLATION")?.observation;
  const gdp = official.get("GDP");
  const currency = data?.market.find((row) => row.key === "USDIDR");
  const spread = rate && inflation ? rate.value - inflation.value : null;
  const fallbackMarket =
    data?.market.filter(
      (row) =>
        row.observation?.status === "published" ||
        row.observation?.status === "cached",
    ).length ?? 0;

  return (
    <article className="macro-page">
      <div className="macro-heading">
        <div>
          <h1>Makro</h1>
          <p>
            Pasar global dan indikator ekonomi Indonesia untuk konteks riset
            saham.
          </p>
        </div>
        <button
          type="button"
          className="macro-refresh"
          disabled={busy}
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />{" "}
          {busy ? "Memuat…" : "Segarkan"}
        </button>
      </div>
      {busy && <p role="status">Memeriksa data makro…</p>}
      {error && (
        <p className="admin-alert" role="alert">
          {data
            ? "Pemeriksaan gagal. Data sebelumnya masih tersedia."
            : "Data makro belum bisa dimuat."}
        </p>
      )}
      {data && (
        <div className="macro-layout">
          <section className="macro-panel" aria-labelledby="macro-domestic">
            <div className="macro-panel-head">
              <h2 id="macro-domestic">
                <Landmark size={19} aria-hidden="true" /> Ekonomi Indonesia
              </h2>
              <small>
                Diperiksa {checkedFmt.format(data.domesticChecked * 1000)} WIB
              </small>
            </div>
            <div className="macro-indicators">
              {data.domestic.map(
                ({
                  key,
                  label,
                  unit,
                  detail,
                  observation,
                  change,
                  changeUnit,
                }) => (
                  <div className="macro-indicator" key={key}>
                    <h3>{label}</h3>
                    <div className="macro-number">
                      {observation ? fmt(observation.value) : "—"}{" "}
                      <small>{unit}</small>
                    </div>
                    <div className="macro-period">
                      {observation
                        ? (observation.period ?? dateLabel(observation.date))
                        : "Data belum tersedia"}
                    </div>
                    {observation && (
                      <>
                        <div className="macro-detail">
                          <Move value={change} unit={changeUnit} />
                          {observation.previousDate && (
                            <span>
                              vs{" "}
                              {observation.previousPeriod ??
                                dateLabel(observation.previousDate)}
                            </span>
                          )}
                        </div>
                        <div className="macro-byline">
                          <Source obs={observation} />
                          <span>{detail}</span>
                        </div>
                      </>
                    )}
                  </div>
                ),
              )}
            </div>
          </section>
          <section className="macro-panel" aria-labelledby="macro-market">
            <div className="macro-panel-head">
              <h2 id="macro-market">
                <Globe size={19} aria-hidden="true" /> Pasar global
              </h2>
              <small>
                Diperiksa {checkedFmt.format(data.marketChecked * 1000)} WIB
              </small>
            </div>
            <div
              className="macro-table"
              tabIndex={0}
              role="region"
              aria-label="Indikator pasar global"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Indikator</th>
                    <th scope="col">Nilai</th>
                    <th scope="col">Perubahan</th>
                  </tr>
                </thead>
                <tbody>
                  {data.market.map(
                    ({
                      key,
                      label,
                      unit,
                      detail,
                      observation,
                      change,
                      changeUnit,
                    }) => (
                      <tr key={key}>
                        <th scope="row">
                          {label}
                          <small>{detail}</small>
                        </th>
                        <td>
                          {observation ? fmt(observation.value) : "—"}
                          <small>{unit}</small>
                        </td>
                        <td>
                          <Move value={change} unit={changeUnit} />
                          <small>
                            {observation
                              ? dateLabel(observation.date)
                              : "Data belum tersedia"}
                          </small>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
            <small className="macro-muted">
              Perubahan dihitung dari hari sebelumnya yang tersedia. Data Yahoo
              tertunda dan dapat berubah selama sesi berjalan.
              {fallbackMarket > 0 &&
                ` ${fallbackMarket} indikator memakai arsip bertanggal.`}
            </small>
          </section>
          <section className="macro-panel macro-context">
            <h2>Konteks pasar</h2>
            <dl>
              <div>
                <dt>BI-Rate dikurangi inflasi</dt>
                <dd>
                  <Move value={spread} unit="pp" />
                </dd>
                <dd className="macro-muted">
                  {rate && inflation
                    ? (rate.period ?? dateLabel(rate.date)) +
                      " · Inflasi " +
                      (inflation.period ?? dateLabel(inflation.date))
                    : "Menunggu kedua rilis"}
                </dd>
              </div>
              <div>
                <dt>Perubahan pertumbuhan PDB</dt>
                <dd>
                  <Move value={gdp?.change ?? null} unit="pp" />
                </dd>
                <dd className="macro-muted">
                  {gdp?.observation?.period ?? "Menunggu rilis PDB"}
                </dd>
              </div>
              <div>
                <dt>Arah rupiah terhadap dolar</dt>
                <dd>
                  {currency?.change == null
                    ? "—"
                    : currency.change > 0
                      ? "Rupiah melemah"
                      : currency.change < 0
                        ? "Rupiah menguat"
                        : "Rupiah stabil"}
                </dd>
                <dd className="macro-muted">
                  Dibaca dari perubahan USD/IDR antarsesi.
                </dd>
              </div>
            </dl>
          </section>
          <details className="macro-sources">
            <summary>Sumber dan tanggal observasi</summary>
            <ul>
              {[...data.market, ...data.domestic].map(
                ({ key, label, observation }) => (
                  <li key={key}>
                    <span>{label}</span>
                    {observation ? (
                      <>
                        <span>
                          {observation.period ?? dateLabel(observation.date)} ·{" "}
                          {status[observation.status]}
                        </span>
                        <Source obs={observation} />
                      </>
                    ) : (
                      <span>Data belum tersedia</span>
                    )}
                  </li>
                ),
              )}
            </ul>
          </details>
        </div>
      )}
    </article>
  );
}
