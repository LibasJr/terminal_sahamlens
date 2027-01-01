import { validate } from "./validation.ts";
import test from "node:test";
import assert from "node:assert/strict";
const date = (i) =>
  new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
function sample(fn, n = 29) {
  return Array.from({ length: n }, (_, i) =>
    ["A", "B"].map((rule) => ({
      rule,
      date: date(i),
      end: date(i + 1),
      regime: "Sideways",
      missing: false,
      trades: Array.from({ length: 5 }, () => ({
        code: rule,
        returns: [fn(rule, i), -2, -2, -2, -2],
      })),
    })),
  ).flat();
}
test("test outcomes cannot affect the frozen choice, refit after four periods", () => {
  const a = validate(
    sample((r, i) => (i < 24 ? (r === "A" ? 1 : 0.9) : r === "A" ? -10 : 10)),
  );
  assert.equal(a.folds.length, 2);
  assert.deepEqual(
    a.ledger.map((x) => x.label),
    ["A · H+1", "A · H+1", "A · H+1", "A · H+1", "B · H+1"],
  );
  assert.equal(a.ledger[0].value, -10);
  assert.equal(a.folds[1].size, 1);
  assert.equal(a.regimes[1].total, a.total);
});
test("no incomplete window, losses and insufficient trades stay cash", () => {
  assert.equal(validate(sample(() => 1, 24)).folds.length, 0);
  assert.equal(validate(sample(() => -1)).total, null);
  const g = sample(() => 1, 25);
  for (const x of g.slice(0, 34)) x.trades = [];
  assert.equal(validate(g).ledger[0].label, "Kas");
});
test("reject unresolved training, report missing test separately, never replace picks", () => {
  const g = sample((r) => (r === "A" ? 2 : 1), 26);
  g[0].end = date(25);
  g[49].missing = true;
  const a = validate(g);
  assert.equal(a.missing, 1);
  assert.equal(a.count, 1);
  assert.equal(a.ledger[0].label, "B · H+1");
  assert.equal(a.ledger[0].value, null);
  assert.equal(a.fixed.find((x) => x.label === "B · H+1").withoutBest, null);
});
test("remove only one tied best period", () => {
  const a = validate(sample(() => 1, 27));
  assert.ok(Math.abs(a.fixed[0].withoutBest - 2.01) < 1e-9);
});
