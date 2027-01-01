import { test } from "node:test";
import assert from "node:assert/strict";
import { score, rank, reference } from "./rating.ts";

const daily = Array.from({ length: 22 }, (_, i) => ({
  time: Date.UTC(2026, 1, i + 1, 9) / 1000,
  open: 100 + i,
  close: 100 + i,
  high: 101 + i,
  low: 99 + i,
  volume: i === 21 ? 130 : 100,
}));
const base = reference(daily, daily.at(-1).time + 8 * 3600);
const annual = [
  {
    currency: "IDR",
    end: "2025-12-31",
    NetIncome: 20,
    StockholdersEquity: 110,
  },
  { currency: "IDR", end: "2024-12-31", NetIncome: 15, StockholdersEquity: 90 },
];
const sample = { code: "TEST", daily, annual };
test("Prior close is used through 16:24 WIB; old data rejected", () => {
  const t = daily.at(-1).time;
  assert.equal(reference(daily, t + 7 * 3600 + 24 * 60).date, "2026-02-21");
  assert.equal(reference(daily, t + 7 * 3600 + 25 * 60).date, "2026-02-22");
  assert.throws(() => reference(daily, t + 8 * 86400));
});
test("Separate scores and weighted result, no look-ahead", () => {
  const x = score(sample, base);
  assert.equal(x.tech, 65);
  assert.equal(x.fund, 100);
  assert.equal(x.roe, 20);
  assert.equal(x.total, 77.25);
  assert.equal(x.high, 121);
  const next = { ...daily.at(-1), time: daily.at(-1).time + 86400, close: 500 };
  assert.deepEqual(score({ ...sample, daily: [...daily, next] }, base), x);
});
test("Exclude missing, incompatible and stale reports; never impute zero", () => {
  for (const patch of [
    { board: "Pemantauan Khusus" },
    { annual: [] },
    { daily: daily.slice(0, -1) },
    { annual: [annual[0], { ...annual[1], currency: "USD" }] },
    { annual: annual.map((x) => ({ ...x, end: x.end.replace("202", "201") })) },
  ])
    assert.throws(() => score({ ...sample, ...patch }, base));
});
test("Ranking is stable for equal scores and ignores input order", () => {
  const a = score(sample, base);
  assert.deepEqual(
    rank([a, { ...a, code: "ABCD" }, { ...a, code: "BEST", total: 90 }]).map(
      (x) => x.code,
    ),
    ["BEST", "ABCD", "TEST"],
  );
});
