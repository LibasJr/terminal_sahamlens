import { archiveInputs, type ArchiveSource } from "./archive.ts";
import { shortlist } from "./evaluation.ts";
import { exitTrade, tradeCosts } from "./walk.ts";
import type { Candle } from "./engine.ts";

export function sessionPlan(source: ArchiveSource) {
  const { ihsg, inputs } = archiveInputs(source);
  const ranking = shortlist(ihsg,inputs.filter(row => !!row.board));
  const selected = ranking.lists.find(group => group.rule === "Mean reversion + filter")!;
  const regime = ranking.base.regime;
  return {
    base: ranking.base, eligible: ranking.eligible, scope: source.master,
    version: "mean-reversion-filter-v1", rule: selected.rule,
    costs: tradeCosts,
    radar: ranking.lists.filter(group => !group.rule.startsWith("Dasar")).map(group => ({
      rule: group.rule,
      picks: group.picks.map(({code,tech,vs,price,z,ratio}) => ({code,tech,vs,price,z,ratio})),
    })),
    reason: regime === "Bearish" ? "IHSG bearish. Filter pasar menahan rencana."
      : selected.picks.length < 5 ? "Kurang dari lima kandidat memenuhi syarat."
      : "Lima kandidat lolos filter dan diurutkan berdasarkan skor teknikal.",
    picks: selected.picks.length === 5 ? selected.picks.map(({code,tech,vs,price,atr,z,ratio,high,low,stop}) => ({
      code, tech, vs, price, atr, z, ratio, high, low, stop,
    })) : [],
  };
}

export function sessionOutcome(
  path: (Candle | null)[], atr: number, costs: typeof tradeCosts,
  anchor: number, reference: number | null,
) {
  if (reference == null) return { state: "missing" };
  // Yahoo can rewrite prior OHLC when an issuer splits its stock.
  if (Math.abs(reference / anchor - 1) > 1e-5) return { state: "changed" };
  const result = exitTrade(path.map(bar => bar ?? undefined),atr,0,path.length,costs);
  if (!result) return { state: "missing" };
  return { state: "done", net: result.net, entry: path[0]!.open, exit: path.at(-1)!.close };
}
