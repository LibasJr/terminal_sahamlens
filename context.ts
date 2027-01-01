import { day, type Input, type Rating } from "./rating.ts";

// Internal grouping of the default universe, not sector index constituents.
export const sectors: Record<string,string> = {
  BBCA: "Keuangan", BBRI: "Keuangan", BMRI: "Keuangan", BBNI: "Keuangan",
  TLKM: "Infrastruktur", ASII: "Perindustrian", ANTM: "Barang baku",
  ICBP: "Konsumen primer", INDF: "Konsumen primer", UNVR: "Konsumen primer",
  PGAS: "Energi", PTBA: "Energi", ADRO: "Energi", AKRA: "Energi",
};

function median(values: (number | null)[]) {
  const sorted = values.filter((x): x is number => x !== null && x > 0 && Number.isFinite(x)).sort((a,b)=>a-b);
  const n = sorted.length;
  return n ? (sorted[Math.floor((n-1)/2)] + sorted[Math.floor(n/2)]) / 2 : null;
}

export function peers(row: Rating, rows: Rating[]) {
  const sector = sectors[row.code];
  const others = rows.filter(x => sector && x.code !== row.code && sectors[x.code] === sector);
  const fy = others.filter(x => x.year === row.year && x.valuation);
  return {
    sector, count: others.length,
    relative: others.length ? row.vs - others.reduce((n,x)=>n+x.vs,0)/others.length : null,
    per: median(fy.map(x=>x.valuation!.per)), pbv: median(fy.map(x=>x.valuation!.pbv)),
  };
}

export function context(index: Input["daily"], inputs: Input[], cutoff: string) {
  const bars = index.filter(x => day(x.time) <= cutoff).slice(-11);
  const groups = new Map<string, {codes:string[], recent:number, prior:number}>();
  for (const row of inputs) {
    const name = sectors[row.code];
    if (!name || bars.length < 11 || day(bars[10].time) !== cutoff) continue;
    const prices = new Map(row.daily.filter(b => b.volume > 0).map(b => [day(b.time), b.close]));
    const [a,b,c] = [0,5,10].map(i => prices.get(day(bars[i].time)) ?? 0);
    if (![a,b,c].every(x => x > 0 && Number.isFinite(x))) continue;
    const g = groups.get(name) ?? {codes:[], recent:0, prior:0};
    g.codes.push(row.code);
    g.recent += 100*(c/b-1);
    g.prior += 100*(b/a-1);
    groups.set(name,g);
  }
  const rotation = Array.from(groups, ([name,g]) => {
    const recent = g.recent/g.codes.length, prior = g.prior/g.codes.length;
    return { name, codes:g.codes.sort(), recent, prior, change:recent-prior };
  }).sort((a,b) => b.change-a.change || a.name.localeCompare(b.name));
  const events = inputs.flatMap(row => (row.events ?? []).map(e => ({...e,code:row.code})))
    .sort((a,b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));
  return { rotation, events, covered:rotation.reduce((n,g)=>n+g.codes.length,0),
    fetched:inputs.filter(x=>x.events !== undefined).length };
}
