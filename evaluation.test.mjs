import test from "node:test";
import assert from "node:assert/strict";
import { compare, feeOnly, evaluateRows, shortlist } from "./evaluation.ts";
import { exitTrade } from "./walk.ts";
const bars = Array.from({ length: 40 }, (_, i) => ({
  time: 86400 * (20000 + i),
  open: 100,
  low: 99,
  high: 150,
  close: 140 - i,
  volume: 20000000,
}));
test("horizon and fee-only execution", () => {
  for (const h of [1, 3, 5]) {
    const r = exitTrade(bars, 2, 0, h);
    assert.ok(
      Math.abs(feeOnly(r.net) - ((bars[h - 1].close * 0.9975) / 1.0015 - 100)) <
        1e-9,
    );
  }
  assert.equal(exitTrade(bars.slice(0, 2), 2, 0, 3), null);
});
test("common cohorts, separate costs, missing and cash", () => {
  const g = {
    rule: "Dasar",
    phase: "Uji 2026",
    trades: Array.from({ length: 5 }, () => ({
      returns: [-0.1, 1, 2, 3, 4],
      actions: "",
    })),
  };
  const a = compare([g, { ...g, missing: true }, { ...g, trades: [] }]);
  const rows = evaluateRows(a, g.phase);
  assert.equal(rows.length, 5);
  assert.equal(rows[0].expectancy, 4);
  const x = rows.at(-1);
  assert.deepEqual(
    [x.accuracy, x.accuracyFee, x.positions, x.cash, x.missing],
    [0, 100, 5, 1, 1],
  );
  assert.equal(evaluateRows(a, "Baru")[0].expectancy, null);
});
test("ranking excludes future candles, special board and bearish filtered picks", () => {
  const inputs = ["BBBA", "AAAA", "CCCC"].map((code) => ({
    code,
    board: code === "CCCC" ? "Pemantauan Khusus" : "Utama",
    daily: bars,
    annual: [],
  }));
  const idx = bars.slice(0, 35);
  const a = shortlist(idx, inputs);
  assert.deepEqual(
    a,
    shortlist(
      idx,
      inputs.map((x) => ({ ...x, daily: idx })),
    ),
  );
  assert.equal(a.base.regime, "Bearish");
  assert.deepEqual(
    a.lists[0].picks.map((p) => p.code),
    ["AAAA", "BBBA"],
  );
  assert.equal(a.lists[1].picks.length, 0);
});
