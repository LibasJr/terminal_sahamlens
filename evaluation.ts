import { features, qualifies, ruleNames, type Groups } from "./research.ts";
import {
  reference,
  technicalScore,
  riskLevels,
  day,
  type Input,
} from "./rating.ts";
import { metrics, liquid } from "./walk.ts";
import type { Candle } from "./engine.ts";

export const exits = ["H+1", "H+3", "H+5", "ATR 1:2", "ATR 2:4"];
const mean = (a: number[]) =>
  a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
export const feeOnly = (net: number) => ((100 + net) * 1.001) / 0.999 - 100;

// All exits use the same complete H+5 cohorts. Incomplete groups stay visible.
export function compare(groups: Groups) {
  return [...new Set(groups.map((g) => g.rule))].flatMap((rule) =>
    exits.map((exit, k) => {
      const results = ["Awal", "Uji 2026", "Baru"].map((phase) => {
        const sample = groups.filter(
          (g) => g.rule === rule && g.phase === phase,
        );
        const active = sample.filter(
          (g) =>
            g.trades.length === 5 &&
            !g.missing &&
            g.trades.every((t) => t.returns.every((v) => v !== null)),
        );
        const returns = active.map((g) => g.trades.map((t) => t.returns[k]!));
        const flat = returns.flat();
        const stats = metrics(returns.map((a) => mean(a)));
        const clean = returns.filter((_, i) =>
          active[i].trades.every((t) => t.actions === ""),
        );
        return {
          ...stats,
          phase,
          positions: flat.length,
          accuracy: flat.length
            ? (100 * flat.filter((v) => v > 0).length) / flat.length
            : null,
          accuracyFee: flat.length
            ? (100 * flat.filter((v) => feeOnly(v) > 1e-10).length) /
              flat.length
            : null,
          fee: mean(flat.map(feeOnly)),
          clean: mean(clean.flat()),
          checked: clean.length,
          cash: sample.filter((g) => !g.trades.length).length,
          missing: sample.filter((g) => g.trades.length).length - active.length,
        };
      });
      return { rule, exit, results };
    }),
  );
}

export function shortlist(index: Candle[], inputs: Input[]) {
  const base = reference(index, index.at(-1)!.time + 86399);
  const dates = index.slice(-20).map((b) => day(b.time));
  const rows = inputs
    .flatMap((x) => {
      try {
        const a = technicalScore(x, base, index.at(-1)!.time + 86399);
        const risk = riskLevels(a.bars);
        const atr = risk?.atr;
        if (!atr || !liquid(a.bars, dates)) return [];
        const { hits, z } = features(a.bars, atr);
        return [
          {
            code: x.code,
            tech: a.tech,
            vs: a.vs,
            price: a.last.close,
            atr,
            stop: risk?.stop ?? null,
            z,
            ratio: a.ratio,
            high: a.high,
            low: a.low,
            hits,
          },
        ];
      } catch {
        return [];
      }
    })
    .sort(
      (a, b) => b.tech - a.tech || b.vs - a.vs || a.code.localeCompare(b.code),
    );
  return {
    base,
    eligible: rows.length, quiet:rows.filter(r=>r.ratio<.8&&r.z<0&&r.z>=-2).slice(0,5),
    lists: ruleNames.flatMap((name, i) =>
      [false, true].map((filter) => ({
        rule: name + (filter ? " + filter" : ""),
        picks: rows
          .filter((r) => qualifies(r.hits, r.z, base.regime, i, filter))
          .slice(0, 5),
      })),
    ),
  };
}

export type Phase = "Awal" | "Uji 2026" | "Baru";
export function evaluateRows(
  evaluation: ReturnType<typeof compare>,
  phase: Phase,
) {
  return evaluation
    .map((x) => ({
      rule: x.rule,
      exit: x.exit,
      early: x.results[0].expectancy,
      ...x.results.find((y) => y.phase === phase)!,
    }))
    .sort(
      (a, b) =>
        (b.expectancy ?? -Infinity) - (a.expectancy ?? -Infinity) ||
        (b.accuracy ?? 0) - (a.accuracy ?? 0),
    );
}

export function exportEvaluation(evaluation: ReturnType<typeof compare>) {
  const header =
    "Periode,Aturan,Keluar,Grup,Posisi,Win fee %,Win posisi neto %,Win grup %,Fee saja %,Neto %,PF grup,DD maks %,Majemuk %,Tanpa aksi %,Grup tanpa aksi,Kas,Data hilang";
  const fmt = (v: string | number | null) =>
    typeof v === "number" ? Number(v.toFixed(5)) : v;
  return [
    header,
    ...(["Awal", "Uji 2026", "Baru"] as const).flatMap((p) =>
      evaluateRows(evaluation, p).map((x) =>
        [
          p,
          x.rule,
          x.exit,
          x.count,
          x.positions,
          x.accuracyFee,
          x.accuracy,
          x.win,
          x.fee,
          x.expectancy,
          x.factor,
          x.drawdown,
          x.total,
          x.clean,
          x.checked,
          x.cash,
          x.missing,
        ]
          .map(fmt)
          .join(","),
      ),
    ),
  ].join("\r\n");
}
