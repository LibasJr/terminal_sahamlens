import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, initial } from "./paper.ts";
const bar = (i) => ({
  time: Date.UTC(2027, 0, 4 + i) / 1000,
  open: 1000,
  close: 1000,
  high: 1020,
  low: 980,
  volume: 3e6,
});
const index = Array.from({ length: 31 }, (_, i) =>
  bar(i < 25 ? i - 29 : i - 25),
);

index[25] = bar(0);
const inputs = ["AAAA", "BBBB", "CCCC", "DDDD", "EEEE"].map((code) => ({
  code,
  board: "Utama",
  daily: index.map((b, i) => ({ ...b, low: i === 26 ? 970 : 980 })),
}));
test("2026 only warms up indicators", () => {
  assert.deepEqual(advance(initial(), index.slice(0, 25), inputs), initial());
});
test("frozen selections and daily replay produce the same result", () => {
  const s = advance(initial(), index.slice(0, 26), inputs);
  assert.equal(s.sessions, 1);
  assert.deepEqual(
    s.accounts.map((x) => x.orders.length),
    [5, 5, 5, 0],
  );
  assert.equal(s.accounts[0].cash, 1e7);
  const next = advance(s, index.slice(0, 27), inputs);
  assert.ok(next.accounts[0].cash < 1e7);
  assert.equal(s.accounts[0].cash, 1e7);
  assert.equal(next.accounts[0].log.length, 5);
  const out = advance(next, index, inputs);
  assert.equal(out.accounts[0].closed, 5);
  assert.equal(out.accounts[0].log.at(-1).event, "H+5");
  assert.deepEqual(out, advance(initial(), index, inputs));
  assert.deepEqual(out, advance(out, index, inputs));
});
test("missing candles never silently settle an order", () => {
  const s = advance(initial(), index.slice(0, 26), inputs);
  assert.throws(() => advance(s, index, inputs.slice(1)), /belum lengkap/);
  assert.equal(s.accounts[0].cash, 1e7);
});
